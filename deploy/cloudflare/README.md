# Cloudflare Free migration plan – Babylon Health ID

## Decision
Use Cloudflare Pages for the public RTL frontend and Cloudflare Workers + D1 + R2 for a serverless backend/data layer. This replaces the unavailable Oracle account and removes Railway from the deployment path.

## Critical architecture change
The current application is a Python Flask server with SQLAlchemy, Tesseract OCR, PostgreSQL, Redis and S3 storage. Cloudflare Workers Free does not run this Flask/Tesseract process unchanged. A proper migration is required:
- Rebuild API endpoints in TypeScript/JavaScript Workers.
- Move relational data model and access rules to D1 (SQLite-compatible SQL).
- Store employee portrait images in a private R2 bucket; serve them only through authenticated Worker endpoints or short-lived signed URLs.
- Move national ID OCR to the employee's browser using a WASM OCR library, or replace it with a separately approved OCR service. Never send ID-card photos to public OCR APIs. Browser OCR accuracy must be validated on authorized Iraqi ID samples.
- Keep the Pages frontend static; all role-protected operations go through Worker APIs.
- Enforce role authorization server-side on every endpoint: employee, HR manager, system administrator. Never trust role fields supplied by the browser.
- Admin approval remains mandatory before badge issuance.

## Free-tier limits
Cloudflare Workers Free currently lists 100,000 Worker requests/day and 10 ms CPU time per invocation. D1 Free lists 5 million rows read/day, 100,000 rows written/day and 5 GB total storage. Pages static asset requests are free/unlimited, but Pages Functions count against Workers quotas. R2 has a free allowance, but storage, Class A/B operations and egress rules must be checked in the current pricing dashboard. Limits can stop writes or API execution after quota exhaustion. This is a pilot-scale design, not a production SLA.

## Deployment prerequisites
1. User owns/controls a Cloudflare account.
2. A domain is recommended; a pages.dev address can be used for the static site, but the official service should use an organization-approved domain.
3. Create D1 database and private R2 bucket in the Cloudflare dashboard.
4. Install Wrangler locally and authenticate with the user's Cloudflare account using `npx wrangler login`.
5. Configure secrets using Wrangler secrets; never place API tokens, admin passwords or employee data in GitHub.
6. Deploy Pages and Worker from a protected GitHub branch after CI checks.
7. Test access control, CSRF, rate limiting, backup/export and restore before entering any actual staff data.

## Production warning
A free Cloudflare account is not a guaranteed production service or an approved Iraqi data-residency arrangement. D1/R2 data location, legal basis, access, retention, incident response and institutional approval must be reviewed before storing national identifiers and employee photos. Do not enter real data or issue official badges until those approvals and security tests are complete.

## Migration status
This document is a migration decision and implementation specification only. It does not mean the Flask application has already been ported, a Cloudflare account connected, D1/R2 provisioned, or a live site deployed. The Oracle Compose files remain as an optional fallback and are not used by this Cloudflare plan.