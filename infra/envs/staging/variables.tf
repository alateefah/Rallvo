variable "api_desired_count" {
  description = "Initial API task count. CI manages it after the first apply (ignore_changes)."
  type        = number
  default     = 0
}

variable "alert_email" {
  description = "Address that receives alerts and budget notifications. Set only in the gitignored private.auto.tfvars."
  type        = string
  sensitive   = true
}
