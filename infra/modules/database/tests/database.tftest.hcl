mock_provider "aws" {}

override_resource {
  target = aws_db_instance.this
  values = {
    endpoint = "rallvo-staging.abc.us-east-1.rds.amazonaws.com:5432"
    address  = "rallvo-staging.abc.us-east-1.rds.amazonaws.com"
    port     = 5432
    master_user_secret = [{
      secret_arn    = "arn:aws:secretsmanager:us-east-1:111111111111:secret:rds!db-x-AbCdEf"
      kms_key_id    = "alias/aws/secretsmanager"
      secret_status = "active"
    }]
  }
}

variables {
  name               = "rallvo-staging"
  private_subnet_ids = ["subnet-aaa", "subnet-bbb"]
  db_sg_id           = "sg-db"
}

run "safe_defaults" {
  command = apply

  assert {
    condition     = aws_db_instance.this.publicly_accessible == false
    error_message = "database must not be public"
  }
  assert {
    condition     = aws_db_instance.this.storage_encrypted == true
    error_message = "storage must be encrypted"
  }
  assert {
    condition     = aws_db_instance.this.deletion_protection == true
    error_message = "deletion protection must be on"
  }
  assert {
    condition     = aws_db_instance.this.skip_final_snapshot == false && aws_db_instance.this.final_snapshot_identifier == "rallvo-staging-final"
    error_message = "a final snapshot is required"
  }
  assert {
    condition     = aws_db_instance.this.backup_retention_period == 7
    error_message = "backups must be kept 7 days"
  }
  assert {
    condition     = aws_db_instance.this.manage_master_user_password == true
    error_message = "master password must be RDS-managed"
  }
  assert {
    condition     = startswith(aws_db_instance.this.engine_version, "17")
    error_message = "engine must be postgres 17"
  }
  assert {
    condition     = aws_db_instance.this.engine == "postgres" && aws_db_instance.this.instance_class == "db.t4g.micro" && aws_db_instance.this.allocated_storage == 20 && aws_db_instance.this.storage_type == "gp3" && aws_db_instance.this.multi_az == false
    error_message = "expected single-AZ postgres db.t4g.micro, 20 GB gp3"
  }
  assert {
    condition     = aws_db_instance.this.max_allocated_storage == 50 && aws_db_instance.this.performance_insights_enabled == false
    error_message = "autoscaling cap 50 GB and no performance insights"
  }
  assert {
    condition     = aws_db_instance.this.username == "rallvo_admin" && aws_db_instance.this.db_name == "rallvo"
    error_message = "unexpected master user or db name"
  }
  assert {
    condition     = aws_db_instance.this.backup_window != "" && aws_db_instance.this.maintenance_window != "" && aws_db_instance.this.backup_window == "07:00-08:00" && aws_db_instance.this.maintenance_window == "sun:08:30-sun:09:30"
    error_message = "non-overlapping low-traffic windows expected"
  }
  assert {
    condition     = one([for p in aws_db_parameter_group.this.parameter : p.value if p.name == "rds.force_ssl"]) == "1"
    error_message = "rds.force_ssl must be 1"
  }
  assert {
    condition     = aws_db_parameter_group.this.family == "postgres17"
    error_message = "parameter group family must be postgres17"
  }
}

run "not_public_and_in_private_subnets" {
  command = apply

  assert {
    condition     = toset(aws_db_subnet_group.this.subnet_ids) == toset(var.private_subnet_ids)
    error_message = "subnet group must use exactly the private subnets"
  }
  assert {
    condition     = aws_db_instance.this.vpc_security_group_ids == toset([var.db_sg_id])
    error_message = "instance must use only the db security group"
  }
  assert {
    condition     = aws_db_instance.this.publicly_accessible == false
    error_message = "database must not be public"
  }
}

run "outputs" {
  command = apply

  assert {
    condition     = output.port == 5432 && output.db_name == "rallvo"
    error_message = "port/db_name outputs wrong"
  }
  assert {
    condition     = startswith(output.master_user_secret_arn, "arn:aws:secretsmanager:")
    error_message = "secret arn output wrong"
  }
  assert {
    condition     = output.endpoint == "rallvo-staging.abc.us-east-1.rds.amazonaws.com"
    error_message = "endpoint output should be the hostname"
  }
}

run "instance_id_output" {
  command = apply

  assert {
    condition     = output.instance_id == "rallvo-staging"
    error_message = "instance_id must be the DB instance identifier"
  }
}
