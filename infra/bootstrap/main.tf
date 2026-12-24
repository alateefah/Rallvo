data "aws_caller_identity" "current" {}

locals {
  account_id = data.aws_caller_identity.current.account_id
  region     = "us-east-1"
  oidc_host  = "token.actions.githubusercontent.com"

  # ARNs of resources created later (envs/staging), built from the fixed names.
  ecr_repo_arn  = "arn:aws:ecr:${local.region}:${local.account_id}:repository/rallvo-api"
  cluster_arn   = "arn:aws:ecs:${local.region}:${local.account_id}:cluster/rallvo-staging"
  service_arn   = "arn:aws:ecs:${local.region}:${local.account_id}:service/rallvo-staging/rallvo-api"
  log_group_arn = "arn:aws:logs:${local.region}:${local.account_id}:log-group:/rallvo/staging/api:*"
  task_def_arns = [for f in ["rallvo-api-staging", "rallvo-api-migrate-staging"] : "arn:aws:ecs:${local.region}:${local.account_id}:task-definition/${f}:*"]
  # The db-bootstrap execution role (reads the database master secret) is deliberately absent.
  pass_role_arns = [for r in ["rallvo-api-staging-task", "rallvo-api-migrate-staging-task", "rallvo-api-staging-exec", "rallvo-api-migrate-staging-exec"] : "arn:aws:iam::${local.account_id}:role/${r}"]
}

# ---------- Terraform state bucket ----------

resource "aws_s3_bucket" "state" {
  bucket = "rallvo-${var.env}-tfstate-${local.account_id}"

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "state" {
  bucket = aws_s3_bucket.state.id

  rule {
    id     = "expire-noncurrent-versions"
    status = "Enabled"

    filter {}

    noncurrent_version_expiration {
      noncurrent_days           = 90
      newer_noncurrent_versions = 10
    }
  }

  depends_on = [aws_s3_bucket_versioning.state]
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket = aws_s3_bucket.state.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_policy" "state" {
  bucket = aws_s3_bucket.state.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "DenyInsecureTransport"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.state.arn, "${aws_s3_bucket.state.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })

  depends_on = [aws_s3_bucket_public_access_block.state]
}

# ---------- GitHub OIDC + deploy role ----------

# Provider v6 no longer requires thumbprint_list (AWS validates GitHub's certificate itself).
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://${local.oidc_host}"
  client_id_list = ["sts.amazonaws.com"]
}

resource "aws_iam_role" "deploy" {
  name = "rallvo-${var.env}-deploy"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Condition = {
        StringEquals = {
          "${local.oidc_host}:sub" = "repo:${var.github_repo}:environment:${var.github_environment}"
          "${local.oidc_host}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "deploy" {
  name = "deploy"
  role = aws_iam_role.deploy.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "EcrAuthToken"
        Effect   = "Allow"
        Action   = "ecr:GetAuthorizationToken"
        Resource = "*"
      },
      {
        Sid    = "EcrPushPull"
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability",
          "ecr:BatchGetImage",
          "ecr:CompleteLayerUpload",
          "ecr:GetDownloadUrlForLayer",
          "ecr:InitiateLayerUpload",
          "ecr:PutImage",
          "ecr:UploadLayerPart",
        ]
        Resource = local.ecr_repo_arn
      },
      {
        # AWS cannot resource-scope these two.
        Sid      = "EcsTaskDefinitions"
        Effect   = "Allow"
        Action   = ["ecs:RegisterTaskDefinition", "ecs:DescribeTaskDefinition"]
        Resource = "*"
      },
      {
        Sid      = "EcsRunMigrate"
        Effect   = "Allow"
        Action   = "ecs:RunTask"
        Resource = local.task_def_arns
        Condition = {
          ArnEquals = { "ecs:cluster" = local.cluster_arn }
        }
      },
      {
        Sid      = "EcsDescribeTasks"
        Effect   = "Allow"
        Action   = "ecs:DescribeTasks"
        Resource = "arn:aws:ecs:${local.region}:${local.account_id}:task/rallvo-staging/*"
        Condition = {
          ArnEquals = { "ecs:cluster" = local.cluster_arn }
        }
      },
      {
        # Stops a migration task that outlived the workflow's timeout.
        Sid      = "EcsStopMigrate"
        Effect   = "Allow"
        Action   = "ecs:StopTask"
        Resource = "arn:aws:ecs:${local.region}:${local.account_id}:task/rallvo-staging/*"
        Condition = {
          ArnEquals = { "ecs:cluster" = local.cluster_arn }
        }
      },
      {
        Sid      = "EcsService"
        Effect   = "Allow"
        Action   = ["ecs:UpdateService", "ecs:DescribeServices"]
        Resource = local.service_arn
      },
      {
        Sid      = "PassTaskRoles"
        Effect   = "Allow"
        Action   = "iam:PassRole"
        Resource = local.pass_role_arns
        Condition = {
          StringEquals = { "iam:PassedToService" = "ecs-tasks.amazonaws.com" }
        }
      },
      {
        Sid      = "ReadMigrateLogs"
        Effect   = "Allow"
        Action   = "logs:GetLogEvents"
        Resource = local.log_group_arn
      },
    ]
  })
}
