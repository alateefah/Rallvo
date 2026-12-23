output "state_bucket" {
  description = "Terraform state bucket name."
  value       = aws_s3_bucket.state.bucket
}

output "deploy_role_arn" {
  description = "Role GitHub Actions assumes via OIDC."
  value       = aws_iam_role.deploy.arn
}
