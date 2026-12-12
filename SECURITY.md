# Security policy

## Reporting a vulnerability

Please report security issues privately, not in a public issue or pull request:

- Email **hello@nx.sa** with the subject `Security report`, or
- use GitHub's private vulnerability reporting on this repository (Security → Report a vulnerability).

Include what you found, where (URL or file), how to reproduce it, and the impact you expect.
We acknowledge reports within three working days and tell you when the fix is deployed.
Please do not access other people's data, degrade the service, or publish details before a fix.

## Scope

| In scope | Out of scope |
|---|---|
| `https://nx.sa` and its paths (`/admin`, `/landing`, `/affiliate`, `/mcp`, `/go`, `/api/*`) | Third-party services we use (Coolify, Cloudflare, Tap, Resend, Zoho) |
| The code in this repository | Denial-of-service and volumetric testing |
| | Social engineering of staff |

## How the platform is protected

The controls of the NX Business Hub (authentication with lockout and two-factor, sessions,
permissions, CSRF and content-security policies, secrets encryption, upload screening,
SSRF protection, audit trail, money safety) are documented in
[`docs/admin/SECURITY_AND_PERMISSIONS.md`](docs/admin/SECURITY_AND_PERMISSIONS.md), and the
recovery procedures in [`docs/admin/OPERATIONS_RUNBOOK.md`](docs/admin/OPERATIONS_RUNBOOK.md).

## Repository hygiene

This repository is public. It must never contain secrets, tokens, passwords, private keys,
customer data or the origin server's address. Secrets live in Coolify environment variables or,
preferably, in the control panel settings, where they are encrypted at rest.

## Supported versions

Only the version deployed on `nx.sa` (the `main` branch) receives security fixes.
