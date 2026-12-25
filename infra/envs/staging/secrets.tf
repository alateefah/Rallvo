# Secret containers only. The founder fills every value by hand; Terraform never sees them.
locals {
  secret_names = [
    "DATABASE_URL",
    "MIGRATOR_DATABASE_URL",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "STRIPE_PRICE_GROUP_PASS",
    "SENTRY_DSN",
    "VAPID_PRIVATE_KEY", # Web Push signing key; the founder generates the pair and fills this by hand
    "CONTACT_NOTIFY_TO", # enquiry inbox address (an email, so a secret, not plain env)
    "db/app",            # JSON {"password": "..."} for the rallvo_app role, read by db-bootstrap
    "db/migrator",       # JSON {"password": "..."} for the rallvo_migrator role, read by db-bootstrap
  ]
}

resource "aws_secretsmanager_secret" "this" {
  for_each = toset(local.secret_names)

  name                    = "rallvo/staging/${each.key}"
  recovery_window_in_days = 7
}
