mock_provider "aws" {}

override_data {
  target = module.network.data.aws_availability_zones.available
  values = { names = ["us-east-1a", "us-east-1b", "us-east-1c"] }
}

override_data {
  target = module.email.data.aws_region.current
  values = { region = "us-east-1", name = "us-east-1" }
}

override_resource {
  target = module.database.aws_db_instance.this
  values = {
    address = "rallvo-staging.abc.us-east-1.rds.amazonaws.com"
    port    = 5432
    master_user_secret = [{
      secret_arn    = "arn:aws:secretsmanager:us-east-1:111111111111:secret:rds!db-x-AbCdEf"
      kms_key_id    = "alias/aws/secretsmanager"
      secret_status = "active"
    }]
  }
}

override_resource {
  target = module.observability.aws_sns_topic.alerts
  values = { arn = "arn:aws:sns:us-east-1:111111111111:rallvo-staging-alerts" }
}

override_resource {
  target = module.email.aws_sesv2_configuration_set.this
  values = { arn = "arn:aws:ses:us-east-1:111111111111:configuration-set/rallvo-staging" }
}

override_resource {
  target = module.api_service.aws_acm_certificate.api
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
  target = module.api_service.aws_iam_role.exec
  values = { arn = "arn:aws:iam::111111111111:role/exec" }
}

override_resource {
  target = module.api_service.aws_iam_role.migrate_exec
  values = { arn = "arn:aws:iam::111111111111:role/migrate-exec" }
}

override_resource {
  target = module.api_service.aws_iam_role.dbbootstrap_exec
  values = { arn = "arn:aws:iam::111111111111:role/dbbootstrap-exec" }
}

override_resource {
  target = module.api_service.aws_iam_role.app_task
  values = { arn = "arn:aws:iam::111111111111:role/task" }
}

override_resource {
  target = module.api_service.aws_iam_role.migrate_task
  values = { arn = "arn:aws:iam::111111111111:role/migrate" }
}

override_resource {
  target = module.api_service.aws_lb.api
  values = {
    arn        = "arn:aws:elasticloadbalancing:us-east-1:111111111111:loadbalancer/app/x/1"
    arn_suffix = "app/x/1"
    dns_name   = "rallvo-staging-123.us-east-1.elb.amazonaws.com"
  }
}

override_resource {
  target = module.api_service.aws_lb_target_group.api
  values = {
    arn        = "arn:aws:elasticloadbalancing:us-east-1:111111111111:targetgroup/x/1"
    arn_suffix = "targetgroup/x/1"
  }
}

override_resource {
  target = module.email.aws_sesv2_email_identity.this
  values = {
    arn = "arn:aws:ses:us-east-1:111111111111:identity/rallvo.com"
    dkim_signing_attributes = {
      tokens                        = ["tokaaa", "tokbbb", "tokccc"]
      status                        = "PENDING"
      signing_attributes_origin     = "AWS_SES"
      current_signing_key_length    = null
      last_key_generation_timestamp = null
      next_signing_key_length       = "RSA_2048_BIT"
      domain_signing_private_key    = null
      domain_signing_selector       = null
    }
  }
}

variables {
  alert_email      = "alerts@example.test"
  vapid_public_key = "test-public-key"
  vapid_subject    = "mailto:test@example.test"
}

run "plain_env_matches_spec" {
  command = apply

  assert {
    condition = alltrue([
      for k, v in {
        APP_ENV                    = "staging"
        NODE_ENV                   = "production"
        TRUST_PROXY                = "1"
        ORGANIZER_APP_ENABLED      = "true"
        PORT                       = "3001"
        FRONTEND_URL               = "https://staging.rallvo.com"
        WEB_URL                    = "https://staging.rallvo.com"
        EMAIL_PROVIDER             = "ses"
        EMAIL_FROM                 = "Rallvo (staging) <noreply@rallvo.com>"
        PAYMENTS_PROVIDER          = "stripe"
        STRIPE_AUTOMATIC_TAX       = "false"
        PAYMENTS_RECONCILE_ENABLED = "true"
        SENTRY_ENVIRONMENT         = "staging"
        LOG_LEVEL                  = "info"
        PUSH_PROVIDER              = "webpush"
        VAPID_PUBLIC_KEY           = "test-public-key"
        VAPID_SUBJECT              = "mailto:test@example.test"
      } : try(local.plain_env[k], null) == v
    ]) && length(local.plain_env) == 17
    error_message = "plain_env must match the spec exactly"
  }
  assert {
    condition     = module.api_service.app_container_env == local.plain_env
    error_message = "the app container must receive exactly plain_env"
  }
}

run "secrets_no_values" {
  command = apply

  assert {
    condition     = length(aws_secretsmanager_secret.this) == 10
    error_message = "expected exactly 10 secrets"
  }
  assert {
    condition     = toset(keys(local.secret_env)) == toset(["CONTACT_NOTIFY_TO", "DATABASE_URL", "SENTRY_DSN", "STRIPE_PRICE_GROUP_PASS", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "VAPID_PRIVATE_KEY"])
    error_message = "app secret_env names wrong"
  }
  assert {
    condition     = local.secret_env["DATABASE_URL"] == aws_secretsmanager_secret.this["DATABASE_URL"].arn && local.secret_env["DATABASE_URL"] != aws_secretsmanager_secret.this["MIGRATOR_DATABASE_URL"].arn
    error_message = "app DATABASE_URL must be the app secret, not the migrator one"
  }
  assert {
    condition     = toset(keys(module.api_service.app_container_secrets)) == toset(["CONTACT_NOTIFY_TO", "DATABASE_URL", "SENTRY_DSN", "STRIPE_PRICE_GROUP_PASS", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "VAPID_PRIVATE_KEY"])
    error_message = "app container secret names wrong"
  }
  assert {
    condition     = module.api_service.app_container_secrets["DATABASE_URL"] == aws_secretsmanager_secret.this["DATABASE_URL"].arn
    error_message = "app DATABASE_URL must be the rallvo/staging/DATABASE_URL secret"
  }
  assert {
    condition     = module.api_service.migrate_container_secrets == { DATABASE_URL = aws_secretsmanager_secret.this["MIGRATOR_DATABASE_URL"].arn }
    error_message = "migrate task must receive only the MIGRATOR_DATABASE_URL secret"
  }
  assert {
    condition     = alltrue([for s in aws_secretsmanager_secret.this : s.recovery_window_in_days == 7])
    error_message = "recovery window must be 7 days"
  }
  assert {
    condition     = toset([for s in aws_secretsmanager_secret.this : s.name]) == toset(["rallvo/staging/DATABASE_URL", "rallvo/staging/MIGRATOR_DATABASE_URL", "rallvo/staging/STRIPE_SECRET_KEY", "rallvo/staging/STRIPE_WEBHOOK_SECRET", "rallvo/staging/STRIPE_PRICE_GROUP_PASS", "rallvo/staging/SENTRY_DSN", "rallvo/staging/db/app", "rallvo/staging/db/migrator", "rallvo/staging/CONTACT_NOTIFY_TO", "rallvo/staging/VAPID_PRIVATE_KEY"])
    error_message = "secret names wrong"
  }
}

run "dns_outputs_split" {
  command = apply

  assert {
    condition     = output.api_alias_record.name == "api.staging.rallvo.com" && output.api_alias_record.type == "ALIAS" && output.api_alias_record.value == "rallvo-staging-123.us-east-1.elb.amazonaws.com"
    error_message = "api alias record must point at the ALB"
  }
  assert {
    condition     = output.api_caa_record == { name = "api.staging.rallvo.com", type = "CAA", value = "0 issue \"amazon.com\"" }
    error_message = "api CAA record must allow amazon.com to issue the certificate"
  }
  assert {
    condition     = output.acm_validation_records == [{ name = "_x.api.staging.rallvo.com.", type = "CNAME", value = "_y.acm-validations.aws." }]
    error_message = "acm records must come from the certificate validation options"
  }
  assert {
    condition     = length(output.ses_dns_records) == 5 && length([for r in output.ses_dns_records : r if r.type == "MX"]) == 1 && length([for r in output.ses_dns_records : r if r.type == "CNAME"]) == 3
    error_message = "ses records must come from module.email (3 DKIM CNAMEs, MX, SPF TXT)"
  }
}
