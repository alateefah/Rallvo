variable "github_repo" {
  description = "GitHub repository allowed to assume the deploy role, as it appears in the OIDC sub claim. This repo uses GitHub's immutable subject format (owner@owner-id/name@repo-id), so a renamed or re-created repository cannot match. Check with: gh api repos/<owner>/<repo>/actions/oidc/customization/sub"
  type        = string
  default     = "alateefah@9999881/Rallvo@1506485454"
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
