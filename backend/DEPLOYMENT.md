# Production deployment checklist

The existing backend is Python/Flask + Tesseract OCR. GitHub Pages and Cloudflare Workers Free do not host this application unchanged. The recommended free pilot target is an Oracle Cloud Infrastructure Always Free Ampere A1 VM, using Docker Compose for Flask, PostgreSQL and Redis, and OCI Object Storage's S3-compatible API for private photos.

Use the complete deployment blueprint in `deploy/oracle/README.md` and `docker-compose.oracle.yml`.

## Required controls
- PostgreSQL (not SQLite) and tested automated backups.
- Redis-backed rate limiting.
- Private object storage for staff photos; national-ID camera frames are processed in memory and not stored.
- HTTPS, secure cookies, strict firewall (only 22 from administrator IP, 80/443 public), no public DB/Redis/app ports.
- Strong secret key, hashed initial admin password, restricted HR role, audit events, request throttling.
- Domain pointing to the VM public IP; Caddy provisions/renews TLS.
- Cloudflare Free may provide DNS/proxy and edge filtering if the organization owns a domain. It must not be used to process OCR or as the only data store.
- Institutional approval, privacy/legal review, data retention/deletion rules, restore drills, monitoring and incident response.

## Important limits
Oracle Always Free has no production SLA. Compute is subject to capacity, and idle VMs may be reclaimed. Cloudflare Workers Free has a 10 ms CPU time limit per invocation and D1 has strict free-tier storage/query quotas. Neither is a substitute for a contracted production hosting environment for national identifiers and employee photos.

Do not enter real employee data or issue official badges until the Directorate approves the hosting/data residency arrangement and security review is completed. OCR + roster matching is not proof of document authenticity or the phone holder's identity; administrative approval is mandatory.
