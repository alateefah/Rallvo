locals {
  domain     = "api.staging.rallvo.com"
  web_origin = "https://staging.rallvo.com"

  plain_env = {
    APP_ENV                    = "staging"
    NODE_ENV                   = "production"
    ORGANIZER_APP_ENABLED      = "true"
    TRUST_PROXY                = "1"
    PORT                       = "3001"
    FRONTEND_URL               = local.web_origin
    WEB_URL                    = local.web_origin
    EMAIL_PROVIDER             = "ses"
    EMAIL_FROM                 = "Rallvo (staging) <noreply@rallvo.com>"
    PAYMENTS_PROVIDER          = "stripe"
    STRIPE_AUTOMATIC_TAX       = "false"
    PAYMENTS_RECONCILE_ENABLED = "true"
    SENTRY_ENVIRONMENT         = "staging"
    LOG_LEVEL                  = "info"
    PUSH_PROVIDER              = "webpush"
    VAPID_PUBLIC_KEY           = var.vapid_public_key
    VAPID_SUBJECT              = var.vapid_subject
  }

  secret_env = {
    for k in ["DATABASE_URL", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_GROUP_PASS", "SENTRY_DSN", "CONTACT_NOTIFY_TO", "VAPID_PRIVATE_KEY"] :
    k => aws_secretsmanager_secret.this[k].arn
  }
}

module "network" {
  source = "../../modules/network"

  name = "rallvo-staging"
}

module "database" {
  source = "../../modules/database"

  name               = "rallvo-staging"
  private_subnet_ids = module.network.private_subnet_ids
  db_sg_id           = module.network.db_sg_id
}

module "observability" {
  source = "../../modules/observability"

  env                     = "staging"
  alert_email             = var.alert_email
  alb_arn_suffix          = module.api_service.alb_arn_suffix
  target_group_arn_suffix = module.api_service.target_group_arn_suffix
  db_instance_id          = module.database.instance_id
}

module "email" {
  source = "../../modules/email"

  domain                 = "rallvo.com"
  mail_from_subdomain    = "bounce-staging"
  configuration_set_name = "rallvo-staging"
  alert_topic_arn        = module.observability.alert_topic_arn
}

module "api_service" {
  source = "../../modules/api_service"

  domain            = local.domain
  vpc_id            = module.network.vpc_id
  public_subnet_ids = module.network.public_subnet_ids
  alb_sg_id         = module.network.alb_sg_id
  task_sg_id        = module.network.task_sg_id
  desired_count     = var.api_desired_count

  plain_env  = local.plain_env
  secret_env = local.secret_env

  migrate_database_url_secret_arn = aws_secretsmanager_secret.this["MIGRATOR_DATABASE_URL"].arn
  db_master_secret_arn            = module.database.master_user_secret_arn
  db_role_secret_arns = {
    app      = aws_secretsmanager_secret.this["db/app"].arn
    migrator = aws_secretsmanager_secret.this["db/migrator"].arn
  }
  db_host                   = module.database.endpoint
  ses_configuration_set_arn = module.email.configuration_set_arn
}
