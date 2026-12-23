# The bucket is not committed (its name embeds the account id). Pass it at init:
#   terraform init -backend-config="bucket=<state_bucket output of infra/bootstrap>"
terraform {
  backend "s3" {
    key          = "staging/terraform.tfstate"
    region       = "us-east-1"
    use_lockfile = true
    encrypt      = true
  }
}
