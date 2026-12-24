mock_provider "aws" {
  override_data {
    target = data.aws_caller_identity.current
    values = {
      account_id = "111111111111"
    }
  }
}

override_resource {
  target = aws_iam_openid_connect_provider.github
  values = {
    arn = "arn:aws:iam::111111111111:oidc-provider/token.actions.githubusercontent.com"
  }
}

override_resource {
  target = aws_iam_role.deploy
  values = {
    arn = "arn:aws:iam::111111111111:role/rallvo-staging-deploy"
  }
}

run "state_bucket_is_locked_down" {
  command = apply

  assert {
    condition     = aws_s3_bucket.state.bucket == "rallvo-staging-tfstate-111111111111"
    error_message = "state bucket name must embed the account id"
  }

  assert {
    condition     = aws_s3_bucket_versioning.state.versioning_configuration[0].status == "Enabled"
    error_message = "state bucket versioning must be Enabled"
  }

  assert {
    condition = alltrue([
      aws_s3_bucket_public_access_block.state.block_public_acls,
      aws_s3_bucket_public_access_block.state.block_public_policy,
      aws_s3_bucket_public_access_block.state.ignore_public_acls,
      aws_s3_bucket_public_access_block.state.restrict_public_buckets,
    ])
    error_message = "all four public access block flags must be true"
  }

  assert {
    condition     = one(aws_s3_bucket_server_side_encryption_configuration.state.rule).apply_server_side_encryption_by_default[0].sse_algorithm == "AES256"
    error_message = "state bucket must use SSE-S3"
  }

  assert {
    condition = anytrue([
      for s in jsondecode(aws_s3_bucket_policy.state.policy).Statement :
      s.Effect == "Deny" && s.Condition.Bool["aws:SecureTransport"] == "false"
    ])
    error_message = "bucket policy must deny non-TLS access"
  }

  assert {
    condition     = output.state_bucket == "rallvo-staging-tfstate-111111111111"
    error_message = "state_bucket output must be the bucket name"
  }
}

run "oidc_trust_is_environment_scoped" {
  command = apply

  assert {
    condition     = aws_iam_role.deploy.name == "rallvo-staging-deploy"
    error_message = "deploy role name"
  }

  assert {
    condition     = contains(aws_iam_openid_connect_provider.github.client_id_list, "sts.amazonaws.com")
    error_message = "OIDC provider client id must be sts.amazonaws.com"
  }

  assert {
    condition     = aws_iam_openid_connect_provider.github.url == "https://token.actions.githubusercontent.com"
    error_message = "OIDC provider url"
  }

  assert {
    condition = (
      jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:sub"]
      == "repo:alateefah@9999881/Rallvo@1506485454:environment:staging"
    )
    error_message = "trust sub must be exactly repo:alateefah@9999881/Rallvo@1506485454:environment:staging (immutable subject format)"
  }

  assert {
    condition = (
      jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:aud"]
      == "sts.amazonaws.com"
    )
    error_message = "trust aud must be sts.amazonaws.com"
  }

  assert {
    condition     = !contains(keys(jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Condition), "StringLike")
    error_message = "trust policy must not use a StringLike wildcard"
  }

  assert {
    condition     = output.deploy_role_arn == "arn:aws:iam::111111111111:role/rallvo-staging-deploy"
    error_message = "deploy_role_arn output"
  }
}

run "passrole_is_limited" {
  command = apply

  assert {
    condition = (
      toset(flatten([
        for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
        s.Resource if s.Action == "iam:PassRole"
      ]))
      == toset([
        "arn:aws:iam::111111111111:role/rallvo-api-staging-task",
        "arn:aws:iam::111111111111:role/rallvo-api-migrate-staging-task",
        "arn:aws:iam::111111111111:role/rallvo-api-staging-exec",
        "arn:aws:iam::111111111111:role/rallvo-api-migrate-staging-exec",
      ])
    )
    error_message = "iam:PassRole must be limited to exactly the two task roles and the app and migrate exec roles"
  }

  assert {
    condition = !anytrue([
      for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
      anytrue([for r in try(tolist(s.Resource), [s.Resource]) : strcontains(r, "dbbootstrap")])
      if s.Action == "iam:PassRole"
    ])
    error_message = "the deploy role must not be able to pass the dbbootstrap exec role"
  }

  assert {
    condition = alltrue([
      for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
      s.Condition.StringEquals["iam:PassedToService"] == "ecs-tasks.amazonaws.com"
      if s.Action == "iam:PassRole"
    ])
    error_message = "iam:PassRole must carry iam:PassedToService = ecs-tasks.amazonaws.com"
  }

  assert {
    condition = alltrue([
      for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
      !contains(try(tolist(s.Action), [s.Action]), "iam:*") && !contains(try(tolist(s.Action), [s.Action]), "*")
    ])
    error_message = "no wildcard actions"
  }
}

run "runtask_scoped_to_cluster" {
  command = apply

  assert {
    condition = (
      toset(flatten([
        for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
        s.Resource if s.Action == "ecs:RunTask"
      ]))
      == toset([
        "arn:aws:ecs:us-east-1:111111111111:task-definition/rallvo-api-staging:*",
        "arn:aws:ecs:us-east-1:111111111111:task-definition/rallvo-api-migrate-staging:*",
      ])
    )
    error_message = "ecs:RunTask must target exactly the two task-definition families"
  }

  assert {
    condition = alltrue([
      for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
      s.Condition.ArnEquals["ecs:cluster"] == "arn:aws:ecs:us-east-1:111111111111:cluster/rallvo-staging"
      if contains(["ecs:RunTask", "ecs:DescribeTasks", "ecs:StopTask"], s.Action)
    ])
    error_message = "RunTask and DescribeTasks must be conditioned on the rallvo-staging cluster"
  }
}

run "stoptask_scoped_to_cluster" {
  command = apply

  assert {
    condition = (
      length([for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement : s if s.Action == "ecs:StopTask"]) == 1
      && toset(flatten([for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement : s.Resource if s.Action == "ecs:StopTask"]))
      == toset(["arn:aws:ecs:us-east-1:111111111111:task/rallvo-staging/*"])
    )
    error_message = "ecs:StopTask must be allowed once, on rallvo-staging tasks only"
  }

  assert {
    condition = alltrue([
      for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
      s.Condition.ArnEquals["ecs:cluster"] == "arn:aws:ecs:us-east-1:111111111111:cluster/rallvo-staging"
      if s.Action == "ecs:StopTask"
    ])
    error_message = "ecs:StopTask must be conditioned on the rallvo-staging cluster"
  }
}

run "describeservices_scoped_to_service" {
  command = apply

  assert {
    condition = alltrue([
      for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
      contains(s.Action, "ecs:DescribeServices") && s.Resource == "arn:aws:ecs:us-east-1:111111111111:service/rallvo-staging/rallvo-api"
      if can(tolist(s.Action)) && contains(tolist(s.Action), "ecs:DescribeServices")
    ])
    error_message = "ecs:DescribeServices must be scoped to the rallvo-api service"
  }
}

run "ecr_scoped_to_repo" {
  command = apply

  assert {
    condition = alltrue([
      for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
      s.Resource == "arn:aws:ecr:us-east-1:111111111111:repository/rallvo-api"
      if can(tolist(s.Action)) && anytrue([for a in tolist(s.Action) : startswith(a, "ecr:")]) && !contains(tolist(s.Action), "ecr:GetAuthorizationToken")
    ])
    error_message = "ECR push/pull must target only the rallvo-api repository"
  }

  assert {
    condition = length([
      for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement : s
      if can(tolist(s.Action)) && contains(tolist(s.Action), "ecr:PutImage")
    ]) == 1
    error_message = "expected exactly one ECR push/pull statement"
  }
}

run "wildcard_resource_actions_only" {
  command = apply

  assert {
    condition = toset(flatten([
      for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
      try(tolist(s.Action), [s.Action]) if s.Resource == "*"
      ])) == toset([
      "ecr:GetAuthorizationToken",
      "ecs:RegisterTaskDefinition",
      "ecs:DescribeTaskDefinition",
    ])
    error_message = "only the three unscopable actions may use Resource *"
  }
}
