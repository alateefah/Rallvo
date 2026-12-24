output "acm_validation_records" {
  description = "Step 1 DNS: ACM validation CNAMEs."
  value       = module.api_service.certificate_validation_records
}

output "ses_dns_records" {
  description = "Step 1 DNS: SES DKIM CNAMEs, MAIL FROM MX and SPF TXT."
  value       = module.email.dns_records
}

output "api_caa_record" {
  description = "Step 1 DNS, before the certificate is validated: let Amazon issue the API certificate. Vercel's default CAA records for rallvo.com allow only other issuers."
  value = {
    name  = local.domain
    type  = "CAA"
    value = "0 issue \"amazon.com\""
  }
}

output "api_alias_record" {
  description = "Final DNS step, after the full apply: point the API hostname at the ALB. ALIAS, not CNAME, because a CNAME cannot sit next to the CAA record."
  value = {
    name  = local.domain
    type  = "ALIAS"
    value = module.api_service.alb_dns_name
  }
}

output "ecr_repository_url" {
  value = module.api_service.ecr_repository_url
}

output "cluster_name" {
  value = module.api_service.cluster_name
}

output "service_name" {
  value = module.api_service.service_name
}

output "app_task_family" {
  value = module.api_service.app_task_family
}

output "migrate_task_family" {
  value = module.api_service.migrate_task_family
}

output "dbbootstrap_task_family" {
  value = module.api_service.dbbootstrap_task_family
}

output "public_subnet_ids" {
  value = module.network.public_subnet_ids
}

output "task_sg_id" {
  value = module.network.task_sg_id
}

output "secret_arns" {
  description = "Secret name to ARN (ARNs are not secret)."
  value       = { for k, s in aws_secretsmanager_secret.this : s.name => s.arn }
}

output "db_endpoint" {
  value = module.database.endpoint
}

output "db_master_secret_arn" {
  value = module.database.master_user_secret_arn
}
