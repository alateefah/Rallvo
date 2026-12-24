# IPv4-only VPC. No NAT gateway: tasks run in public subnets with a per-task public IP
# and leave through the internet gateway. Private subnets (database) have no default route.

data "aws_availability_zones" "available" {
  state = "available"
}

locals {
  azs = slice(data.aws_availability_zones.available.names, 0, var.az_count)

  sg_ids = {
    alb  = aws_security_group.alb.id
    task = aws_security_group.task.id
    db   = aws_security_group.db.id
  }

  # The ONLY security-group rules in this module. Each has exactly one of cidr_ipv4 / source_sg.
  # Task egress 443 goes out via the internet gateway (tasks have public IPs). DNS needs no rule:
  # security groups do not filter traffic to the Amazon DNS resolver.
  sg_rules = {
    alb_in_http  = { direction = "ingress", sg = "alb", from_port = 80, to_port = 80, ip_protocol = "tcp", cidr_ipv4 = "0.0.0.0/0", source_sg = null }
    alb_in_https = { direction = "ingress", sg = "alb", from_port = 443, to_port = 443, ip_protocol = "tcp", cidr_ipv4 = "0.0.0.0/0", source_sg = null }
    alb_out_task = { direction = "egress", sg = "alb", from_port = var.app_port, to_port = var.app_port, ip_protocol = "tcp", cidr_ipv4 = null, source_sg = "task" }
    task_in_alb  = { direction = "ingress", sg = "task", from_port = var.app_port, to_port = var.app_port, ip_protocol = "tcp", cidr_ipv4 = null, source_sg = "alb" }
    task_out_web = { direction = "egress", sg = "task", from_port = 443, to_port = 443, ip_protocol = "tcp", cidr_ipv4 = "0.0.0.0/0", source_sg = null }
    task_out_db  = { direction = "egress", sg = "task", from_port = 5432, to_port = 5432, ip_protocol = "tcp", cidr_ipv4 = null, source_sg = "db" }
    db_in_task   = { direction = "ingress", sg = "db", from_port = 5432, to_port = 5432, ip_protocol = "tcp", cidr_ipv4 = null, source_sg = "task" }
  }
}

resource "aws_vpc" "this" {
  cidr_block           = var.cidr
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = { Name = var.name }
}

resource "aws_internet_gateway" "this" {
  vpc_id = aws_vpc.this.id

  tags = { Name = var.name }
}

resource "aws_subnet" "public" {
  count = var.az_count

  vpc_id                  = aws_vpc.this.id
  cidr_block              = cidrsubnet(var.cidr, 8, count.index)
  availability_zone       = local.azs[count.index]
  map_public_ip_on_launch = false # ECS assigns a public IP per task

  tags = { Name = "${var.name}-public-${substr(local.azs[count.index], -1, 1)}" }
}

resource "aws_subnet" "private" {
  count = var.az_count

  vpc_id                  = aws_vpc.this.id
  cidr_block              = cidrsubnet(var.cidr, 8, count.index + 10)
  availability_zone       = local.azs[count.index]
  map_public_ip_on_launch = false

  tags = { Name = "${var.name}-private-${substr(local.azs[count.index], -1, 1)}" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.this.id

  tags = { Name = "${var.name}-public" }
}

resource "aws_route" "public_internet" {
  route_table_id         = aws_route_table.public.id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.this.id
}

resource "aws_route_table_association" "public" {
  count = var.az_count

  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

# Deliberately has no default route: the database has no path to or from the internet.
resource "aws_route_table" "private" {
  vpc_id = aws_vpc.this.id

  tags = { Name = "${var.name}-private" }
}

resource "aws_route_table_association" "private" {
  count = var.az_count

  subnet_id      = aws_subnet.private[count.index].id
  route_table_id = aws_route_table.private.id
}

# Security groups. Rules are separate resources so the groups can reference each other.

resource "aws_security_group" "alb" {
  name        = "${var.name}-alb"
  description = "Public ALB"
  vpc_id      = aws_vpc.this.id

  tags = { Name = "${var.name}-alb" }
}

resource "aws_security_group" "task" {
  name        = "${var.name}-task"
  description = "API Fargate tasks"
  vpc_id      = aws_vpc.this.id

  tags = { Name = "${var.name}-task" }
}

resource "aws_security_group" "db" {
  name        = "${var.name}-db"
  description = "RDS Postgres"
  vpc_id      = aws_vpc.this.id

  tags = { Name = "${var.name}-db" }
}

resource "aws_vpc_security_group_ingress_rule" "this" {
  for_each = { for k, r in local.sg_rules : k => r if r.direction == "ingress" }

  security_group_id            = local.sg_ids[each.value.sg]
  description                  = each.key
  ip_protocol                  = each.value.ip_protocol
  from_port                    = each.value.from_port
  to_port                      = each.value.to_port
  cidr_ipv4                    = each.value.cidr_ipv4
  referenced_security_group_id = each.value.source_sg == null ? null : local.sg_ids[each.value.source_sg]
}

resource "aws_vpc_security_group_egress_rule" "this" {
  for_each = { for k, r in local.sg_rules : k => r if r.direction == "egress" }

  security_group_id            = local.sg_ids[each.value.sg]
  description                  = each.key
  ip_protocol                  = each.value.ip_protocol
  from_port                    = each.value.from_port
  to_port                      = each.value.to_port
  cidr_ipv4                    = each.value.cidr_ipv4
  referenced_security_group_id = each.value.source_sg == null ? null : local.sg_ids[each.value.source_sg]
}
