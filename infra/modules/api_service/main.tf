# API service: ECR, ECS cluster/service (Fargate Spot by default), ALB, ACM, logs and IAM roles.
# Security-group rules live only in modules/network. DNS lives in Vercel, so ACM validation
# records are an output for the founder to create by hand.

data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

locals {
  cluster_name   = "${var.name_prefix}-${var.env}"
  app_family     = "${var.name_prefix}-api-${var.env}"
  migrate_family = "${var.name_prefix}-api-migrate-${var.env}"
  boot_family    = "${var.name_prefix}-api-dbbootstrap-${var.env}"
  log_group      = "/${var.name_prefix}/${var.env}/api"

  app_image     = "${aws_ecr_repository.api.repository_url}:${var.bootstrap_image_tag}"
  migrate_image = "${aws_ecr_repository.api.repository_url}:${var.bootstrap_image_tag}-migrate"

  ecs_tasks_trust = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  log_config = { for prefix in ["app", "migrate", "dbbootstrap"] : prefix => {
    logDriver = "awslogs"
    options = {
      "awslogs-group"         = aws_cloudwatch_log_group.api.name
      "awslogs-region"        = data.aws_region.current.region
      "awslogs-stream-prefix" = prefix
    }
  } }
}

# ---------- ECR ----------
resource "aws_ecr_repository" "api" {
  name                 = "${var.name_prefix}-api"
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }
}

resource "aws_ecr_lifecycle_policy" "api" {
  repository = aws_ecr_repository.api.name
  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Keep the bootstrap images"
        selection = {
          tagStatus     = "tagged"
          tagPrefixList = ["bootstrap"]
          countType     = "imageCountMoreThan"
          countNumber   = 2
        }
        action = { type = "expire" }
      },
      {
        rulePriority = 2
        description  = "Keep the last 20 images"
        selection = {
          tagStatus   = "any"
          countType   = "imageCountMoreThan"
          countNumber = 20
        }
        action = { type = "expire" }
      },
    ]
  })
}

# ---------- ECS cluster ----------
resource "aws_ecs_cluster" "this" {
  name = local.cluster_name

  setting {
    name  = "containerInsights"
    value = "disabled"
  }
}

resource "aws_ecs_cluster_capacity_providers" "this" {
  cluster_name       = aws_ecs_cluster.this.name
  capacity_providers = ["FARGATE", "FARGATE_SPOT"]

  # One-off run-task calls without --launch-type run on on-demand FARGATE.
  default_capacity_provider_strategy {
    capacity_provider = "FARGATE"
    weight            = 1
  }
}

resource "aws_cloudwatch_log_group" "api" {
  name              = local.log_group
  retention_in_days = 30
}

# ---------- IAM ----------
# Three execution roles, one per task, each reading only its own secrets (the ":key::" suffix is
# not part of the ARN). The deploy role may pass only the app and migrate ones: a pipeline
# compromise must not be able to start a task that reads the database master secret.
locals {
  exec_roles = {
    app         = { name = "${local.app_family}-exec", secrets = distinct(values(var.secret_env)) }
    migrate     = { name = "${local.migrate_family}-exec", secrets = [var.migrate_database_url_secret_arn] }
    dbbootstrap = { name = "${local.boot_family}-exec", secrets = [var.db_master_secret_arn, var.db_role_secret_arns.app, var.db_role_secret_arns.migrator] }
  }
}

resource "aws_iam_role" "exec" {
  name               = local.exec_roles.app.name
  assume_role_policy = local.ecs_tasks_trust
}

resource "aws_iam_role" "migrate_exec" {
  name               = local.exec_roles.migrate.name
  assume_role_policy = local.ecs_tasks_trust
}

resource "aws_iam_role" "dbbootstrap_exec" {
  name               = local.exec_roles.dbbootstrap.name
  assume_role_policy = local.ecs_tasks_trust
}

resource "aws_iam_role_policy_attachment" "exec_managed" {
  role       = aws_iam_role.exec.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy_attachment" "migrate_exec_managed" {
  role       = aws_iam_role.migrate_exec.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy_attachment" "dbbootstrap_exec_managed" {
  role       = aws_iam_role.dbbootstrap_exec.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy" "exec_secrets" {
  name = "read-secrets"
  role = aws_iam_role.exec.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "secretsmanager:GetSecretValue"
      Resource = local.exec_roles.app.secrets
    }]
  })
}

resource "aws_iam_role_policy" "migrate_exec_secrets" {
  name = "read-secrets"
  role = aws_iam_role.migrate_exec.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "secretsmanager:GetSecretValue"
      Resource = local.exec_roles.migrate.secrets
    }]
  })
}

resource "aws_iam_role_policy" "dbbootstrap_exec_secrets" {
  name = "read-secrets"
  role = aws_iam_role.dbbootstrap_exec.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "secretsmanager:GetSecretValue"
      Resource = local.exec_roles.dbbootstrap.secrets
    }]
  })
}

resource "aws_iam_role" "app_task" {
  name               = "${local.app_family}-task"
  assume_role_policy = local.ecs_tasks_trust
}

resource "aws_iam_role_policy" "app_task_ses" {
  name = "send-email"
  role = aws_iam_role.app_task.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = ["ses:SendEmail", "ses:SendRawEmail"]
      # In the SES sandbox, SendEmail is also authorised against the recipient's verified
      # identity, so every identity in this account is allowed; the From condition keeps the
      # API sending only as Rallvo.
      Resource = [
        "arn:aws:ses:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:identity/*",
        var.ses_configuration_set_arn,
      ]
      Condition = {
        StringLike = { "ses:FromAddress" = "*@${var.ses_from_domain}" }
      }
    }]
  })
}

# No permissions: migrations and db-bootstrap talk to the database only.
resource "aws_iam_role" "migrate_task" {
  name               = "${local.migrate_family}-task"
  assume_role_policy = local.ecs_tasks_trust
}

# ---------- Task definitions ----------
resource "aws_ecs_task_definition" "app" {
  family                   = local.app_family
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "256"
  memory                   = "512"
  execution_role_arn       = aws_iam_role.exec.arn
  task_role_arn            = aws_iam_role.app_task.arn

  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([{
    name             = "api"
    image            = local.app_image
    essential        = true
    portMappings     = [{ containerPort = var.app_port, protocol = "tcp" }]
    environment      = [for k, v in var.plain_env : { name = k, value = v }]
    secrets          = [for k, v in var.secret_env : { name = k, valueFrom = v }]
    logConfiguration = local.log_config["app"]
  }])
}

resource "aws_ecs_task_definition" "migrate" {
  family                   = local.migrate_family
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "256"
  memory                   = "512"
  execution_role_arn       = aws_iam_role.migrate_exec.arn
  task_role_arn            = aws_iam_role.migrate_task.arn

  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([{
    name             = "migrate"
    image            = local.migrate_image
    essential        = true
    command          = ["prisma", "migrate", "deploy", "--schema", "prisma/schema.prisma"]
    environment      = [{ name = "NODE_ENV", value = "production" }]
    secrets          = [{ name = "DATABASE_URL", valueFrom = var.migrate_database_url_secret_arn }]
    logConfiguration = local.log_config["migrate"]
  }])
}

# Founder-run only, never by CI.
resource "aws_ecs_task_definition" "dbbootstrap" {
  family                   = local.boot_family
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "256"
  memory                   = "512"
  execution_role_arn       = aws_iam_role.dbbootstrap_exec.arn
  task_role_arn            = aws_iam_role.migrate_task.arn

  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([{
    name      = "dbbootstrap"
    image     = local.migrate_image
    essential = true
    command   = ["psql", "-v", "ON_ERROR_STOP=1", "-f", "db/bootstrap.sql"]
    environment = [
      { name = "PGHOST", value = var.db_host },
      { name = "PGDATABASE", value = "rallvo" },
      { name = "PGSSLMODE", value = "require" },
    ]
    secrets = [
      { name = "PGUSER", valueFrom = "${var.db_master_secret_arn}:username::" },
      { name = "PGPASSWORD", valueFrom = "${var.db_master_secret_arn}:password::" },
      { name = "APP_PASSWORD", valueFrom = "${var.db_role_secret_arns.app}:password::" },
      { name = "MIGRATOR_PASSWORD", valueFrom = "${var.db_role_secret_arns.migrator}:password::" },
    ]
    logConfiguration = local.log_config["dbbootstrap"]
  }])
}

# ---------- ACM ----------
resource "aws_acm_certificate" "api" {
  domain_name       = var.domain
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_acm_certificate_validation" "api" {
  certificate_arn         = aws_acm_certificate.api.arn
  validation_record_fqdns = [for o in aws_acm_certificate.api.domain_validation_options : o.resource_record_name]

  timeouts {
    create = "45m"
  }
}

# ---------- ALB ----------
resource "aws_lb" "api" {
  name                       = local.cluster_name
  load_balancer_type         = "application"
  internal                   = false
  subnets                    = var.public_subnet_ids
  security_groups            = [var.alb_sg_id]
  drop_invalid_header_fields = true
  enable_deletion_protection = false
}

resource "aws_lb_target_group" "api" {
  name                 = "${local.cluster_name}-api"
  port                 = var.app_port
  protocol             = "HTTP"
  target_type          = "ip"
  vpc_id               = var.vpc_id
  deregistration_delay = 30

  health_check {
    path                = "/health"
    matcher             = "200"
    interval            = 15
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
}

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.api.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type = "redirect"

    redirect {
      port        = "443"
      protocol    = "HTTPS"
      status_code = "HTTP_301"
    }
  }
}

resource "aws_lb_listener" "https" {
  load_balancer_arn = aws_lb.api.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = aws_acm_certificate_validation.api.certificate_arn

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }
}

# ---------- ECS service ----------
resource "aws_ecs_service" "api" {
  name                              = "${var.name_prefix}-api"
  cluster                           = aws_ecs_cluster.this.id
  task_definition                   = aws_ecs_task_definition.app.arn
  desired_count                     = var.desired_count
  health_check_grace_period_seconds = 60
  enable_execute_command            = false
  propagate_tags                    = "SERVICE"

  capacity_provider_strategy {
    capacity_provider = var.use_spot ? "FARGATE_SPOT" : "FARGATE"
    weight            = 1
  }

  network_configuration {
    subnets          = var.public_subnet_ids
    security_groups  = [var.task_sg_id]
    assign_public_ip = true
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = var.app_port
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  # CI rolls task definitions and scales; Terraform only creates the service at zero tasks.
  lifecycle {
    ignore_changes = [task_definition, desired_count]
  }

  depends_on = [aws_lb_listener.https, aws_ecs_cluster_capacity_providers.this]
}
