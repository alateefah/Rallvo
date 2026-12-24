mock_provider "aws" {}

override_resource {
  target = aws_sns_topic.alerts
  values = {
    arn = "arn:aws:sns:us-east-1:111111111111:rallvo-staging-alerts"
  }
}

variables {
  env                     = "staging"
  alert_email             = "alerts@example.com"
  alb_arn_suffix          = "app/rallvo-staging/0123456789abcdef"
  target_group_arn_suffix = "targetgroup/rallvo-api/0123456789abcdef"
  db_instance_id          = "rallvo-staging"
}

run "budget_amount_and_alerts" {
  command = apply

  assert {
    condition     = aws_budgets_budget.monthly.limit_amount == "75"
    error_message = "budget limit must be 75"
  }
  assert {
    condition     = length(aws_budgets_budget.monthly.notification) == 3
    error_message = "expect three budget notifications"
  }
  assert {
    condition     = join(",", nonsensitive(sort([for n in aws_budgets_budget.monthly.notification : format("%s-%d", n.notification_type, n.threshold)]))) == "ACTUAL-100,ACTUAL-80,FORECASTED-100"
    error_message = "expect 80 actual, 100 actual, 100 forecasted"
  }
}

run "budget_ignores_credits_and_refunds" {
  command = apply

  assert {
    condition     = aws_budgets_budget.monthly.cost_types[0].include_credit == false && aws_budgets_budget.monthly.cost_types[0].include_refund == false
    error_message = "budget must exclude credits and refunds"
  }
}

run "health_alarm" {
  command = apply

  assert {
    condition     = aws_cloudwatch_metric_alarm.healthy_hosts.metric_name == "HealthyHostCount"
    error_message = "alarm must watch HealthyHostCount"
  }
  assert {
    condition     = aws_cloudwatch_metric_alarm.healthy_hosts.comparison_operator == "LessThanThreshold"
    error_message = "must fire when below the threshold"
  }
  assert {
    condition     = aws_cloudwatch_metric_alarm.healthy_hosts.threshold == 1
    error_message = "threshold must be 1"
  }
}

run "alarms_notify_topic" {
  command = apply

  assert {
    condition = alltrue([
      for a in [
        aws_cloudwatch_metric_alarm.alb_5xx,
        aws_cloudwatch_metric_alarm.healthy_hosts,
        aws_cloudwatch_metric_alarm.db_free_storage,
        aws_cloudwatch_metric_alarm.db_cpu,
      ] : contains(a.alarm_actions, aws_sns_topic.alerts.arn) && contains(a.ok_actions, aws_sns_topic.alerts.arn)
    ])
    error_message = "every alarm must alarm and recover to the alerts topic"
  }
  assert {
    condition     = output.alert_topic_arn == "arn:aws:sns:us-east-1:111111111111:rallvo-staging-alerts"
    error_message = "output must expose the topic ARN"
  }
  assert {
    condition     = aws_cloudwatch_metric_alarm.db_free_storage.threshold == 2147483648
    error_message = "storage threshold must be 2 GiB"
  }
}

run "alert_email_validated" {
  command = plan

  variables {
    alert_email = "not-an-email"
  }

  expect_failures = [var.alert_email]
}
