# Security policy

## Reporting a vulnerability

Please report security issues privately through GitHub:
**Security → Report a vulnerability** on this repository.
Do not open a public issue, pull request or discussion for a security problem.

Include what you found, how to reproduce it, and what an attacker could do with it.
We aim to acknowledge reports within 3 working days.

## Scope

- The web app (`apps/web`) and the API (`apps/api`) in this repository.
- Out of scope: denial-of-service, social engineering, and findings that need a
  compromised device or account.

## Our practices

- No secrets in the repository. Each app reads its own untracked `.env` file;
  GitHub secret scanning and push protection are on.
- CI fails on any high or critical advisory in production dependencies
  (`pnpm audit --prod --audit-level high`); Dependabot opens weekly update PRs.
- Payments use Stripe-hosted checkout: card details never reach Rallvo's servers.
- The API sends security headers (Helmet), allows only the configured web origin
  (CORS), validates every request body, and never returns internal error details.
- Logs record a request's method, route pattern, status and request id only — never
  path values, query strings, headers or bodies, which can carry tokens or personal details.
  Server-error details have those values redacted.
- Error monitoring (Sentry) collects no personal or request data automatically, and every
  error, span and log is scrubbed of URLs, query strings, headers and IPs before it is sent.
  Session Replay is off.
- Demo and test data are fictional.
