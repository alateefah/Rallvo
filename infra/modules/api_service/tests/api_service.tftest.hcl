mock_provider "aws" {
  override_data {
    target = data.aws_caller_identity.current
    values = { account_id = "111111111111" }
  }
  override_data {
    target = data.aws_region.current
    values = { region = "us-east-1" }
  }
}

override_resource {
  target = aws_acm_certificate.api
  values = {
    arn = "arn:aws:acm:us-east-1:111111111111:certificate/abc"
    domain_validation_options = [{
      domain_name           = "api.staging.rallvo.com"
      resource_record_name  = "_x.api.staging.rallvo.com."
      resource_record_type  = "CNAME"
      resource_record_value = "_y.acm-validations.aws."
    }]
  }
}

override_resource {
  target = aws_iam_role.exec
  values = { arn = "arn:aws:iam::111111111111:role/exec" }
}

override_resource {
  target = aws_iam_role.migrate_exec
  values = { arn = "arn:aws:iam::111111111111:role/migrate-exec" }
}

override_resource {
  target = aws_iam_role.dbbootstrap_exec
  values = { arn = "arn:aws:iam::111111111111:role/dbbootstrap-exec" }
}

override_resource {
  target = aws_iam_role.app_task
  values = { arn = "arn:aws:iam::111111111111:role/task" }
}

override_resource {
  target = aws_iam_role.migrate_task
  values = { arn = "arn:aws:iam::111111111111:role/migrate" }
}

override_resource {
  target = aws_lb.api
  values = { arn = "arn:aws:elasticloadbalancing:us-east-1:111111111111:loadbalancer/app/x/1", arn_suffix = "app/x/1" }
}

override_resource {
  target = aws_lb_target_group.api
  values = { arn = "arn:aws:elasticloadbalancing:us-east-1:111111111111:targetgroup/x/1", arn_suffix = "targetgroup/x/1" }
}

variables {
  domain                          = "api.staging.rallvo.com"
  vpc_id                          = "vpc-1"
  public_subnet_ids               = ["subnet-a", "subnet-b"]
  alb_sg_id                       = "sg-alb"
  task_sg_id                      = "sg-task"
  db_host                         = "db.example.internal"
  ses_configuration_set_arn       = "arn:aws:ses:us-east-1:111111111111:configuration-set/rallvo-staging"
  migrate_database_url_secret_arn = "arn:aws:secretsmanager:us-east-1:111111111111:secret:m"
  db_master_secret_arn            = "arn:aws:secretsmanager:us-east-1:111111111111:secret:root"
  db_role_secret_arns = {
    app      = "arn:aws:secretsmanager:us-east-1:111111111111:secret:ra"
    migrator = "arn:aws:secretsmanager:us-east-1:111111111111:secret:rm"
  }
  secret_env = { DATABASE_URL = "arn:aws:secretsmanager:us-east-1:111111111111:secret:a" }
  plain_env  = { NODE_ENV = "production", PORT = "3001" }
}

run "first_apply_starts_with_zero_tasks" {
  command = apply

  assert {
    condition     = aws_ecs_service.api.desired_count == 0
    error_message = "first apply must start with zero tasks"
  }
}

run "names_match_bootstrap_deploy_role" {
  command = apply

  assert {
    condition     = aws_ecr_repository.api.name == "rallvo-api" && aws_ecs_cluster.this.name == "rallvo-staging" && aws_ecs_service.api.name == "rallvo-api"
    error_message = "ECR, cluster and service names must match bootstrap"
  }
  assert {
    condition     = aws_ecs_task_definition.app.family == "rallvo-api-staging" && aws_ecs_task_definition.migrate.family == "rallvo-api-migrate-staging" && aws_ecs_task_definition.dbbootstrap.family == "rallvo-api-dbbootstrap-staging"
    error_message = "task families must match bootstrap"
  }
  assert {
    condition     = aws_iam_role.exec.name == "rallvo-api-staging-exec" && aws_iam_role.migrate_exec.name == "rallvo-api-migrate-staging-exec" && aws_iam_role.dbbootstrap_exec.name == "rallvo-api-dbbootstrap-staging-exec" && aws_iam_role.app_task.name == "rallvo-api-staging-task" && aws_iam_role.migrate_task.name == "rallvo-api-migrate-staging-task"
    error_message = "role names must match bootstrap"
  }
  assert {
    condition     = aws_cloudwatch_log_group.api.name == "/rallvo/staging/api" && aws_cloudwatch_log_group.api.retention_in_days == 30
    error_message = "log group name or retention wrong"
  }
  assert {
    condition     = aws_ecr_repository.api.image_tag_mutability == "IMMUTABLE" && aws_ecr_repository.api.image_scanning_configuration[0].scan_on_push == true
    error_message = "ECR must be immutable with scan on push"
  }
  assert {
    condition     = jsondecode(aws_ecr_lifecycle_policy.api.policy).rules[1].selection.countNumber == 20
    error_message = "ECR must keep the last 20 images"
  }
}

run "service_uses_fargate_spot" {
  command = apply

  assert {
    condition     = length(aws_ecs_service.api.capacity_provider_strategy) == 1 && one(aws_ecs_service.api.capacity_provider_strategy).capacity_provider == "FARGATE_SPOT" && one(aws_ecs_service.api.capacity_provider_strategy).weight == 1
    error_message = "default must be exactly FARGATE_SPOT weight 1"
  }
  assert {
    condition     = toset(aws_ecs_cluster_capacity_providers.this.capacity_providers) == toset(["FARGATE", "FARGATE_SPOT"])
    error_message = "cluster needs both capacity providers"
  }
}

run "service_uses_on_demand_when_spot_off" {
  command = apply
  variables {
    use_spot = false
  }

  assert {
    condition     = one(aws_ecs_service.api.capacity_provider_strategy).capacity_provider == "FARGATE"
    error_message = "use_spot=false must use FARGATE"
  }
}

run "health_check_is_root_health" {
  command = apply

  assert {
    condition     = aws_lb_target_group.api.health_check[0].path == "/health" && aws_lb_target_group.api.health_check[0].matcher == "200"
    error_message = "health check must be /health expecting 200"
  }
  assert {
    condition     = aws_lb_target_group.api.target_type == "ip" && aws_lb_target_group.api.port == 3001
    error_message = "target group must be ip on 3001"
  }
}

run "service_ignores_task_definition" {
  command = apply

  assert {
    condition     = aws_ecs_service.api.deployment_circuit_breaker[0].rollback == true && aws_ecs_service.api.deployment_circuit_breaker[0].enable == true
    error_message = "circuit breaker with rollback must be on"
  }
}

run "target_group_has_no_create_before_destroy" {
  command = apply

  assert {
    condition     = aws_lb_target_group.api.name == "rallvo-staging-api"
    error_message = "target group keeps its fixed name (alarms and deploy rely on it)"
  }
}

run "listeners" {
  command = apply

  assert {
    condition     = aws_lb_listener.https.ssl_policy == "ELBSecurityPolicy-TLS13-1-2-2021-06" && aws_lb_listener.https.port == 443
    error_message = "HTTPS listener policy wrong"
  }
  assert {
    condition     = aws_lb_listener.http.default_action[0].redirect[0].status_code == "HTTP_301" && aws_lb_listener.http.default_action[0].redirect[0].protocol == "HTTPS"
    error_message = "HTTP must redirect 301 to HTTPS"
  }
}

run "exec_roles_read_only_their_own_secrets" {
  command = apply

  assert {
    condition = toset(flatten([for s in jsondecode(aws_iam_role_policy.exec_secrets.policy).Statement : s.Resource])) == toset([
      "arn:aws:secretsmanager:us-east-1:111111111111:secret:a",
    ])
    error_message = "app exec role must read exactly the secret_env secrets"
  }
  assert {
    condition = toset(flatten([for s in jsondecode(aws_iam_role_policy.migrate_exec_secrets.policy).Statement : s.Resource])) == toset([
      "arn:aws:secretsmanager:us-east-1:111111111111:secret:m",
    ])
    error_message = "migrate exec role must read exactly the migrator DATABASE_URL secret"
  }
  assert {
    condition = toset(flatten([for s in jsondecode(aws_iam_role_policy.dbbootstrap_exec_secrets.policy).Statement : s.Resource])) == toset([
      "arn:aws:secretsmanager:us-east-1:111111111111:secret:root",
      "arn:aws:secretsmanager:us-east-1:111111111111:secret:ra",
      "arn:aws:secretsmanager:us-east-1:111111111111:secret:rm",
    ])
    error_message = "dbbootstrap exec role must read exactly the master and two role secrets"
  }
  assert {
    condition = alltrue([
      for p in [aws_iam_role_policy.exec_secrets.policy, aws_iam_role_policy.migrate_exec_secrets.policy, aws_iam_role_policy.dbbootstrap_exec_secrets.policy] :
      jsondecode(p).Statement[0].Action == "secretsmanager:GetSecretValue"
    ])
    error_message = "only GetSecretValue is allowed"
  }
}

run "task_definitions_use_their_own_exec_role" {
  command = apply

  assert {
    condition     = aws_ecs_task_definition.app.execution_role_arn == aws_iam_role.exec.arn && aws_ecs_task_definition.migrate.execution_role_arn == aws_iam_role.migrate_exec.arn && aws_ecs_task_definition.dbbootstrap.execution_role_arn == aws_iam_role.dbbootstrap_exec.arn
    error_message = "each task definition must use its own execution role"
  }
  assert {
    condition     = length(toset([aws_iam_role.exec.arn, aws_iam_role.migrate_exec.arn, aws_iam_role.dbbootstrap_exec.arn])) == 3
    error_message = "the three execution roles must be distinct"
  }
}

run "task_roles" {
  command = apply

  assert {
    condition = toset(flatten([for s in jsondecode(aws_iam_role_policy.app_task_ses.policy).Statement : s.Resource])) == toset([
      "arn:aws:ses:us-east-1:111111111111:identity/*",
      "arn:aws:ses:us-east-1:111111111111:configuration-set/rallvo-staging",
    ])
    error_message = "app task may send via identities in this account (sandbox checks the recipient) and the configuration set"
  }
  assert {
    condition     = jsondecode(aws_iam_role_policy.app_task_ses.policy).Statement[0].Condition.StringLike["ses:FromAddress"] == "*@rallvo.com"
    error_message = "app task may send only as @rallvo.com"
  }
  assert {
    condition     = toset(flatten([for s in jsondecode(aws_iam_role_policy.app_task_ses.policy).Statement : s.Action])) == toset(["ses:SendEmail", "ses:SendRawEmail"])
    error_message = "app task actions must be SendEmail and SendRawEmail"
  }
}

run "migrate_task_has_only_migrator_url" {
  command = apply

  assert {
    condition     = jsondecode(aws_ecs_task_definition.migrate.container_definitions)[0].secrets == [{ name = "DATABASE_URL", valueFrom = "arn:aws:secretsmanager:us-east-1:111111111111:secret:m" }]
    error_message = "migrate secrets must be only DATABASE_URL from the migrator secret"
  }
  assert {
    condition     = jsondecode(aws_ecs_task_definition.migrate.container_definitions)[0].environment == [{ name = "NODE_ENV", value = "production" }]
    error_message = "migrate env must be NODE_ENV only"
  }
  assert {
    condition     = jsondecode(aws_ecs_task_definition.migrate.container_definitions)[0].command == ["prisma", "migrate", "deploy", "--schema", "prisma/schema.prisma"]
    error_message = "migrate command wrong"
  }
}

run "dbbootstrap_task" {
  command = apply

  assert {
    condition = { for s in jsondecode(aws_ecs_task_definition.dbbootstrap.container_definitions)[0].secrets : s.name => s.valueFrom } == {
      PGUSER            = "arn:aws:secretsmanager:us-east-1:111111111111:secret:root:username::"
      PGPASSWORD        = "arn:aws:secretsmanager:us-east-1:111111111111:secret:root:password::"
      APP_PASSWORD      = "arn:aws:secretsmanager:us-east-1:111111111111:secret:ra:password::"
      MIGRATOR_PASSWORD = "arn:aws:secretsmanager:us-east-1:111111111111:secret:rm:password::"
    }
    error_message = "dbbootstrap secrets wrong"
  }
  assert {
    condition = { for e in jsondecode(aws_ecs_task_definition.dbbootstrap.container_definitions)[0].environment : e.name => e.value } == {
      PGHOST     = "db.example.internal"
      PGDATABASE = "rallvo"
      PGSSLMODE  = "require"
    }
    error_message = "dbbootstrap env wrong"
  }
  assert {
    condition     = jsondecode(aws_ecs_task_definition.dbbootstrap.container_definitions)[0].command == ["psql", "-v", "ON_ERROR_STOP=1", "-f", "db/bootstrap.sql"]
    error_message = "dbbootstrap command wrong"
  }
  assert {
    condition     = aws_ecs_task_definition.dbbootstrap.task_role_arn == aws_iam_role.migrate_task.arn
    error_message = "dbbootstrap must use the migrate task role"
  }
}

run "secrets_not_in_plain_env" {
  command = apply

  assert {
    condition     = length(setintersection([for e in jsondecode(aws_ecs_task_definition.app.container_definitions)[0].environment : e.name], keys(var.secret_env))) == 0
    error_message = "secret names must not appear in plain environment"
  }
  assert {
    condition     = jsondecode(aws_ecs_task_definition.app.container_definitions)[0].secrets == [{ name = "DATABASE_URL", valueFrom = "arn:aws:secretsmanager:us-east-1:111111111111:secret:a" }]
    error_message = "app secrets must come from secret_env"
  }
}

run "task_definitions_are_arm64_fargate" {
  command = apply

  assert {
    condition     = aws_ecs_task_definition.app.runtime_platform[0].cpu_architecture == "ARM64" && aws_ecs_task_definition.app.runtime_platform[0].operating_system_family == "LINUX" && aws_ecs_task_definition.app.cpu == "256" && aws_ecs_task_definition.app.memory == "512"
    error_message = "expected 256/512 Linux ARM64"
  }
  assert {
    condition     = toset(aws_ecs_task_definition.app.requires_compatibilities) == toset(["FARGATE"]) && aws_ecs_task_definition.app.network_mode == "awsvpc"
    error_message = "expected awsvpc FARGATE"
  }
  assert {
    condition     = aws_ecs_task_definition.migrate.runtime_platform[0].cpu_architecture == "ARM64" && aws_ecs_task_definition.migrate.runtime_platform[0].operating_system_family == "LINUX"
    error_message = "migrate family must be Linux ARM64"
  }
  assert {
    condition     = aws_ecs_task_definition.dbbootstrap.runtime_platform[0].cpu_architecture == "ARM64" && aws_ecs_task_definition.dbbootstrap.runtime_platform[0].operating_system_family == "LINUX"
    error_message = "dbbootstrap family must be Linux ARM64"
  }
}

run "task_definition_images_use_bootstrap_tags" {
  command = apply

  assert {
    condition     = endswith(jsondecode(aws_ecs_task_definition.app.container_definitions)[0].image, ":${var.bootstrap_image_tag}")
    error_message = "app image must be :<bootstrap_image_tag>"
  }
  assert {
    condition     = endswith(jsondecode(aws_ecs_task_definition.migrate.container_definitions)[0].image, ":${var.bootstrap_image_tag}-migrate")
    error_message = "migrate image must be :<bootstrap_image_tag>-migrate"
  }
  assert {
    condition     = endswith(jsondecode(aws_ecs_task_definition.dbbootstrap.container_definitions)[0].image, ":${var.bootstrap_image_tag}-migrate")
    error_message = "dbbootstrap image must be :<bootstrap_image_tag>-migrate"
  }
}

run "ecr_lifecycle_keeps_bootstrap_images" {
  command = apply

  assert {
    condition = (
      length(jsondecode(aws_ecr_lifecycle_policy.api.policy).rules) == 2
      && jsondecode(aws_ecr_lifecycle_policy.api.policy).rules[0].rulePriority == 1
      && jsondecode(aws_ecr_lifecycle_policy.api.policy).rules[0].description == "Keep the bootstrap images"
      && jsondecode(aws_ecr_lifecycle_policy.api.policy).rules[0].selection == {
        tagStatus     = "tagged"
        tagPrefixList = ["bootstrap"]
        countType     = "imageCountMoreThan"
        countNumber   = 2
      }
      && jsondecode(aws_ecr_lifecycle_policy.api.policy).rules[0].action.type == "expire"
    )
    error_message = "rule 1 must keep the bootstrap-prefixed images"
  }
  assert {
    condition = (
      jsondecode(aws_ecr_lifecycle_policy.api.policy).rules[1].rulePriority == 2
      && jsondecode(aws_ecr_lifecycle_policy.api.policy).rules[1].selection.tagStatus == "any"
      && jsondecode(aws_ecr_lifecycle_policy.api.policy).rules[1].selection.countNumber == 20
    )
    error_message = "rule 2 must be the keep-20 rule"
  }
}

run "cluster_default_strategy_is_on_demand_fargate" {
  command = apply

  assert {
    condition     = length(aws_ecs_cluster_capacity_providers.this.default_capacity_provider_strategy) == 1 && one(aws_ecs_cluster_capacity_providers.this.default_capacity_provider_strategy).capacity_provider == "FARGATE" && one(aws_ecs_cluster_capacity_providers.this.default_capacity_provider_strategy).weight == 1
    error_message = "cluster default strategy must be FARGATE weight 1"
  }
}

run "validation_records_output" {
  command = apply

  assert {
    condition     = length(output.certificate_validation_records) == 1
    error_message = "expected one validation record"
  }
  assert {
    condition     = output.certificate_validation_records[0].name == "_x.api.staging.rallvo.com." && output.certificate_validation_records[0].type == "CNAME" && output.certificate_validation_records[0].value == "_y.acm-validations.aws."
    error_message = "record fields wrong"
  }
}

run "arn_suffix_outputs" {
  command = apply

  assert {
    condition     = output.alb_arn_suffix == "app/x/1" && output.target_group_arn_suffix == "targetgroup/x/1"
    error_message = "arn suffix outputs must come from the ALB and target group"
  }
}

run "dbbootstrap_family_output" {
  command = apply

  assert {
    condition     = output.dbbootstrap_task_family == "rallvo-api-dbbootstrap-staging"
    error_message = "dbbootstrap_task_family output wrong"
  }
}

run "container_wiring_outputs" {
  command = apply

  assert {
    condition     = output.app_container_env == { NODE_ENV = "production", PORT = "3001" } && output.app_container_secrets == { DATABASE_URL = "arn:aws:secretsmanager:us-east-1:111111111111:secret:a" }
    error_message = "app container env/secrets must mirror the inputs"
  }
  assert {
    condition     = output.migrate_container_secrets == { DATABASE_URL = "arn:aws:secretsmanager:us-east-1:111111111111:secret:m" }
    error_message = "migrate container must receive only the migrator DATABASE_URL"
  }
}
