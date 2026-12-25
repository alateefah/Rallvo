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

variable "vapid_public_key" {
  description = "Public half of the Web Push (VAPID) key pair. The founder generates the pair and sets this only in the gitignored private.auto.tfvars."
  type        = string
}

variable "vapid_subject" {
  description = "VAPID contact, an https:// URL (preferred) or a mailto: address. The founder sets it only in the gitignored private.auto.tfvars."
  type        = string
  sensitive   = true
}
