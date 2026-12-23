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
