mock_provider "aws" {}

override_data {
  target = data.aws_availability_zones.available
  values = {
    names = ["us-east-1a", "us-east-1b", "us-east-1c"]
  }
}

override_resource {
  target = aws_security_group.alb
  values = { id = "sg-alb" }
}

override_resource {
  target = aws_security_group.task
  values = { id = "sg-task" }
}

override_resource {
  target = aws_security_group.db
  values = { id = "sg-db" }
}

variables {
  name = "rallvo-staging"
}

run "two_azs_each" {
  command = apply

  assert {
    condition     = length(output.public_subnet_ids) == 2
    error_message = "expected 2 public subnets"
  }

  assert {
    condition     = length(output.private_subnet_ids) == 2
    error_message = "expected 2 private subnets"
  }

  assert {
    condition     = alltrue([for s in aws_subnet.public : s.map_public_ip_on_launch == false])
    error_message = "public subnets must not auto-assign public IPs (ECS assigns per task)"
  }
}

run "private_has_no_internet_route" {
  command = apply

  assert {
    condition     = aws_route.public_internet.destination_cidr_block == "0.0.0.0/0" && aws_route.public_internet.route_table_id == aws_route_table.public.id
    error_message = "the default route must live on the public route table"
  }

  assert {
    condition     = aws_route.public_internet.route_table_id != aws_route_table.private.id
    error_message = "no default route may target the private route table"
  }

  assert {
    condition     = length(aws_route_table.private.route) == 0
    error_message = "private route table must have no inline routes"
  }

  assert {
    condition     = alltrue([for a in aws_route_table_association.private : a.route_table_id == aws_route_table.private.id])
    error_message = "private subnets must use the private route table"
  }
}

run "no_inline_sg_rules" {
  command = apply

  assert {
    condition = alltrue([
      for sg in [aws_security_group.alb, aws_security_group.task, aws_security_group.db] :
      length(sg.ingress) == 0 && length(sg.egress) == 0
    ])
    error_message = "security groups must not have inline rules"
  }
}

run "sg_rules_are_exactly" {
  command = apply

  assert {
    condition = jsonencode({
      for k, r in aws_vpc_security_group_ingress_rule.this : k => [r.security_group_id, r.ip_protocol, r.from_port, r.to_port, r.cidr_ipv4, r.referenced_security_group_id]
      }) == jsonencode({
      alb_in_http  = ["sg-alb", "tcp", 80, 80, "0.0.0.0/0", null]
      alb_in_https = ["sg-alb", "tcp", 443, 443, "0.0.0.0/0", null]
      task_in_alb  = ["sg-task", "tcp", 3001, 3001, null, "sg-alb"]
      db_in_task   = ["sg-db", "tcp", 5432, 5432, null, "sg-task"]
    })
    error_message = "ingress rules must be exactly the expected set"
  }

  assert {
    condition = jsonencode({
      for k, r in aws_vpc_security_group_egress_rule.this : k => [r.security_group_id, r.ip_protocol, r.from_port, r.to_port, r.cidr_ipv4, r.referenced_security_group_id]
      }) == jsonencode({
      alb_out_task = ["sg-alb", "tcp", 3001, 3001, null, "sg-task"]
      task_out_web = ["sg-task", "tcp", 443, 443, "0.0.0.0/0", null]
      task_out_db  = ["sg-task", "tcp", 5432, 5432, null, "sg-db"]
    })
    error_message = "egress rules must be exactly the expected set"
  }
}

run "app_port_is_followed" {
  command = apply

  variables {
    app_port = 8080
  }

  assert {
    condition     = aws_vpc_security_group_ingress_rule.this["task_in_alb"].from_port == 8080 && aws_vpc_security_group_ingress_rule.this["task_in_alb"].to_port == 8080 && aws_vpc_security_group_egress_rule.this["alb_out_task"].from_port == 8080 && aws_vpc_security_group_egress_rule.this["alb_out_task"].to_port == 8080
    error_message = "task ingress and ALB egress must follow app_port"
  }
}

run "rejects_bad_az_count" {
  command = plan

  variables {
    az_count = 1
  }

  expect_failures = [var.az_count]
}

run "rejects_bad_cidr" {
  command = plan

  variables {
    cidr = "10.0.0.0/24"
  }

  expect_failures = [var.cidr]
}
