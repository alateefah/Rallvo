terraform {
  required_version = ">= 1.10, < 2.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # State starts LOCAL (this root creates the bucket, so it cannot use it yet).
  # After the first apply, migrate state into the bucket:
  #   1. Uncomment the backend block below. Leave `bucket` as the placeholder and never write the
  #      account id into this file (do not commit the edit).
  #   2. Run `terraform init -migrate-state -backend-config="bucket=<state_bucket output>"` and
  #      answer "yes" to copy the local state.
  #   3. Confirm with `terraform state list`, then delete terraform.tfstate*.
  # `use_lockfile` gives S3-native locking (Terraform >= 1.10); no DynamoDB table is needed.
  #
  # backend "s3" {
  #   bucket       = "rallvo-staging-tfstate-<account id>"
  #   key          = "bootstrap/terraform.tfstate"
  #   region       = "us-east-1"
  #   use_lockfile = true
  #   encrypt      = true
  # }
}

provider "aws" {
  region = "us-east-1"

  default_tags {
    tags = {
      Project   = "rallvo"
      Env       = "staging"
      ManagedBy = "terraform"
    }
  }
}
