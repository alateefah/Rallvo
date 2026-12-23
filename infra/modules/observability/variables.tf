variable "env" {
  description = "Environment name, used in resource names (for example staging)."
  type        = string
}

variable "alert_email" {
  description = "Address that receives alerts and budget notifications. Never commit a value."
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+$", var.alert_email))
    error_message = "alert_email must look like an email address."
  }
}

variable "monthly_budget_usd" {
  description = "Monthly cost budget in US dollars."
  type        = number
  default     = 75

  validation {
    condition     = var.monthly_budget_usd > 0
    error_message = "monthly_budget_usd must be greater than 0."
  }
}

variable "alb_arn_suffix" {
  description = "ARN suffix of the load balancer (app/name/id), for CloudWatch dimensions."
  type        = string
}

variable "target_group_arn_suffix" {
  description = "ARN suffix of the target group (targetgroup/name/id), for CloudWatch dimensions."
  type        = string
}

variable "db_instance_id" {
  description = "RDS DB instance identifier."
  type        = string
}
