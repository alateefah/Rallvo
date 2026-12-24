variable "domain" {
  description = "Domain to verify as the SES identity."
  type        = string
}

variable "mail_from_subdomain" {
  description = "Single DNS label for the custom MAIL FROM domain, under var.domain."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9]([a-z0-9-]*[a-z0-9])?$", var.mail_from_subdomain))
    error_message = "mail_from_subdomain must be a single DNS label (lowercase letters, digits, hyphens; no dots)."
  }
}

variable "configuration_set_name" {
  description = "Name of the default SES configuration set."
  type        = string
}

variable "alert_topic_arn" {
  description = "SNS topic that receives bounce and complaint events."
  type        = string
}
