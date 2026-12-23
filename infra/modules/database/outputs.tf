output "endpoint" {
  description = "Database hostname (without port)."
  value       = aws_db_instance.this.address
}

output "port" {
  value = aws_db_instance.this.port
}

output "db_name" {
  value = aws_db_instance.this.db_name
}

output "master_user_secret_arn" {
  description = "ARN of the RDS-managed master user secret."
  value       = aws_db_instance.this.master_user_secret[0].secret_arn
}

output "instance_id" {
  description = "DB instance identifier, for CloudWatch alarm dimensions."
  value       = aws_db_instance.this.identifier
}
