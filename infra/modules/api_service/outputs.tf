output "alb_dns_name" {
  value = aws_lb.api.dns_name
}

output "ecr_repository_url" {
  value = aws_ecr_repository.api.repository_url
}

output "cluster_name" {
  value = aws_ecs_cluster.this.name
}

output "service_name" {
  value = aws_ecs_service.api.name
}

output "app_task_family" {
  value = aws_ecs_task_definition.app.family
}

output "migrate_task_family" {
  value = aws_ecs_task_definition.migrate.family
}

output "certificate_validation_records" {
  description = "CNAME records to create in DNS (Vercel) for ACM validation."
  value = [for o in aws_acm_certificate.api.domain_validation_options : {
    name  = o.resource_record_name
    type  = o.resource_record_type
    value = o.resource_record_value
  }]
}

output "log_group_name" {
  value = aws_cloudwatch_log_group.api.name
}

output "alb_arn_suffix" {
  description = "ARN suffix of the load balancer, for CloudWatch alarm dimensions."
  value       = aws_lb.api.arn_suffix
}

output "target_group_arn_suffix" {
  description = "ARN suffix of the target group, for CloudWatch alarm dimensions."
  value       = aws_lb_target_group.api.arn_suffix
}

output "dbbootstrap_task_family" {
  value = aws_ecs_task_definition.dbbootstrap.family
}

# Names and ARNs only (no values), so callers and tests can verify what each task receives.
output "app_container_env" {
  description = "Plain environment of the app container."
  value       = { for e in jsondecode(aws_ecs_task_definition.app.container_definitions)[0].environment : e.name => e.value }
}

output "app_container_secrets" {
  description = "App container secrets: env var name to Secrets Manager ARN."
  value       = { for s in jsondecode(aws_ecs_task_definition.app.container_definitions)[0].secrets : s.name => s.valueFrom }
}

output "migrate_container_secrets" {
  description = "Migrate container secrets: env var name to Secrets Manager ARN."
  value       = { for s in jsondecode(aws_ecs_task_definition.migrate.container_definitions)[0].secrets : s.name => s.valueFrom }
}
