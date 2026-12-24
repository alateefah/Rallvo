variable "name_prefix" {
  description = "Resource name prefix (rallvo)."
  type        = string
  default     = "rallvo"
}

variable "env" {
  description = "Environment name (staging)."
  type        = string
  default     = "staging"
}

variable "domain" {
  description = "Public API hostname; the ACM certificate and ALB listener serve it."
  type        = string
}

variable "vpc_id" {
  description = "VPC for the target group."
  type        = string
}

variable "public_subnet_ids" {
  description = "Public subnets for the ALB and the tasks."
  type        = list(string)
}

variable "alb_sg_id" {
  description = "Security group attached to the ALB."
  type        = string
}

variable "task_sg_id" {
  description = "Security group attached to the tasks."
  type        = string
}

variable "app_port" {
  description = "Container port of the API."
  type        = number
  default     = 3001
}

variable "plain_env" {
  description = "Plain environment for the API container."
  type        = map(string)
  default     = {}
}

variable "secret_env" {
  description = "API secrets: env var name to Secrets Manager ARN."
  type        = map(string)
  default     = {}
}

variable "migrate_database_url_secret_arn" {
  description = "Secret holding the migrator DATABASE_URL."
  type        = string
}

variable "db_master_secret_arn" {
  description = "RDS-managed master secret (JSON with username and password keys)."
  type        = string
}

variable "db_role_secret_arns" {
  description = "Secrets (JSON with a password key) for the app and migrator database roles."
  type = object({
    app      = string
    migrator = string
  })
}

variable "db_host" {
  description = "Database hostname for the one-off db-bootstrap task."
  type        = string
}

variable "ses_from_domain" {
  description = "Domain the API may send as (ses:FromAddress must end in @this)."
  type        = string
  default     = "rallvo.com"
}

variable "ses_configuration_set_arn" {
  description = "SES configuration set the API may send through."
  type        = string
}

variable "desired_count" {
  description = "Initial task count; CI manages it afterwards (ignore_changes)."
  type        = number
  default     = 0
}

variable "bootstrap_image_tag" {
  description = "Image tag the first task definitions point at."
  type        = string
  default     = "bootstrap"
}

variable "use_spot" {
  description = "Run the service on Fargate Spot (staging). Production sets false."
  type        = bool
  default     = true
}
