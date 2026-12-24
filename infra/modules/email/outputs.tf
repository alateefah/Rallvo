output "identity_arn" {
  description = "ARN of the SES domain identity."
  value       = aws_sesv2_email_identity.this.arn
}

output "configuration_set_arn" {
  description = "ARN of the default configuration set."
  value       = aws_sesv2_configuration_set.this.arn
}

output "dns_records" {
  description = "DNS records to create at the DNS host: 3 DKIM CNAMEs, MAIL FROM MX and SPF TXT."
  value = concat(
    [
      for t in aws_sesv2_email_identity.this.dkim_signing_attributes[0].tokens : {
        name  = "${t}._domainkey.${var.domain}"
        type  = "CNAME"
        value = "${t}.dkim.amazonses.com"
      }
    ],
    [
      {
        name  = local.mail_from_domain
        type  = "MX"
        value = "10 feedback-smtp.${data.aws_region.current.region}.amazonses.com"
      },
      {
        name  = local.mail_from_domain
        type  = "TXT"
        value = "v=spf1 include:amazonses.com ~all"
      },
    ]
  )
}
