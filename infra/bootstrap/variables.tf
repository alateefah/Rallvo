variable "github_repo" {
  description = "GitHub repository (owner/name) allowed to assume the deploy role."
  type        = string
  default     = "alateefah/Rallvo"
}

variable "github_environment" {
  description = "GitHub Actions environment whose jobs may assume the deploy role."
  type        = string
  default     = "staging"
}

variable "env" {
  description = "Environment name, used in resource names."
  type        = string
  default     = "staging"
}
