mock_provider "aws" {}

override_data {
  target = data.aws_caller_identity.current
  values = {
    account_id = "111111111111"
    arn        = "arn:aws:iam::111111111111:user/x"
  }
}

override_data {
  target = data.aws_region.current
  values = {
    region = "us-east-1"
    name   = "us-east-1"
  }
}

override_resource {
  target = aws_sesv2_configuration_set.this
  values = {
    arn = "arn:aws:ses:us-east-1:111111111111:configuration-set/rallvo-staging"
  }
}

override_resource {
  target = aws_sesv2_email_identity.this
  values = {
    arn = "arn:aws:ses:us-east-1:111111111111:identity/rallvo.com"
    # A nested block is overridden with a single object, not a list.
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
  domain                 = "rallvo.com"
  mail_from_subdomain    = "bounce-staging"
  configuration_set_name = "rallvo-staging"
  alert_topic_arn        = "arn:aws:sns:us-east-1:111111111111:rallvo-staging-alerts"
}

run "mail_from_is_staging_subdomain" {
  command = apply

  assert {
    condition     = aws_sesv2_email_identity_mail_from_attributes.this.mail_from_domain == "bounce-staging.rallvo.com"
    error_message = "MAIL FROM must be bounce-staging.rallvo.com"
  }
  assert {
    condition     = aws_sesv2_email_identity_mail_from_attributes.this.behavior_on_mx_failure == "USE_DEFAULT_VALUE"
    error_message = "must fall back to the default MAIL FROM"
  }
}

run "default_configuration_set" {
  command = apply

  assert {
    condition     = aws_sesv2_email_identity.this.configuration_set_name == "rallvo-staging"
    error_message = "identity must default to the rallvo-staging configuration set"
  }
}

run "dns_records_shape" {
  command = apply

  assert {
    condition     = length(output.dns_records) == 5
    error_message = "expect 3 DKIM CNAMEs, 1 MX, 1 TXT"
  }
  assert {
    condition     = length([for r in output.dns_records : r if r.type == "CNAME"]) == 3
    error_message = "expect 3 CNAMEs"
  }
  assert {
    condition     = contains([for r in output.dns_records : r.name if r.type == "CNAME"], "tokaaa._domainkey.rallvo.com")
    error_message = "DKIM CNAME name wrong"
  }
  assert {
    condition     = contains([for r in output.dns_records : r.value if r.type == "CNAME"], "tokbbb.dkim.amazonses.com")
    error_message = "DKIM CNAME value wrong"
  }
  assert {
    condition     = one([for r in output.dns_records : r if r.type == "MX"]).value == "10 feedback-smtp.us-east-1.amazonses.com"
    error_message = "MX value wrong"
  }
  assert {
    condition     = one([for r in output.dns_records : r if r.type == "MX"]).name == "bounce-staging.rallvo.com"
    error_message = "MX name wrong"
  }
  assert {
    condition     = one([for r in output.dns_records : r if r.type == "TXT"]).value == "v=spf1 include:amazonses.com ~all"
    error_message = "SPF value wrong (no quote characters)"
  }
  assert {
    condition     = one([for r in output.dns_records : r if r.type == "TXT"]).name == "bounce-staging.rallvo.com"
    error_message = "SPF name wrong"
  }
}

run "ses_can_publish_alerts" {
  command = apply

  assert {
    condition = length([
      for s in jsondecode(aws_sns_topic_policy.this.policy).Statement : s
      if try(s.Principal.Service, "") == "ses.amazonaws.com"
      && contains(s.Action, "SNS:Publish")
      && try(s.Condition.ArnEquals["aws:SourceArn"], "") == "arn:aws:ses:us-east-1:111111111111:configuration-set/rallvo-staging"
      && try(s.Condition.StringEquals["aws:SourceAccount"], "") == "111111111111"
      && s.Resource == "arn:aws:sns:us-east-1:111111111111:rallvo-staging-alerts"
    ]) == 1
    error_message = "SES must be allowed to publish, scoped by source account and configuration set"
  }
  assert {
    condition = length([
      for s in jsondecode(aws_sns_topic_policy.this.policy).Statement : s
      if try(s.Condition.StringEquals["AWS:SourceOwner"], "") == "111111111111"
    ]) == 1
    error_message = "owner default access statement must be kept"
  }
  assert {
    condition     = aws_sns_topic_policy.this.arn == "arn:aws:sns:us-east-1:111111111111:rallvo-staging-alerts"
    error_message = "policy must attach to the alert topic"
  }
}

run "events_go_to_alert_topic" {
  command = apply

  assert {
    condition     = toset(aws_sesv2_configuration_set_event_destination.alerts.event_destination[0].matching_event_types) == toset(["BOUNCE", "COMPLAINT"])
    error_message = "only bounce and complaint events"
  }
  assert {
    condition     = aws_sesv2_configuration_set_event_destination.alerts.event_destination[0].sns_destination[0].topic_arn == "arn:aws:sns:us-east-1:111111111111:rallvo-staging-alerts"
    error_message = "events must go to the alert topic"
  }
}

run "mail_from_must_be_single_label" {
  command = plan
  variables {
    mail_from_subdomain = "a.b"
  }
  expect_failures = [var.mail_from_subdomain]
}
