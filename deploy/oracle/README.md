# Oracle Always Free deployment – Babylon Health ID

This is a deployment blueprint for a single Oracle Cloud Infrastructure (OCI) Always Free Ampere VM. It is not a claim that a cloud account or VM has already been provisioned.

## Why OCI
The existing service is Python/Flask + Tesseract OCR. OCI VM can run the existing Docker image without porting the OCR pipeline to JavaScript. Cloudflare Workers Free is not a replacement for this backend: it is a JavaScript/Wasm edge runtime with a 10 ms CPU budget per request. Cloudflare can optionally provide DNS/proxy/WAF after a domain is configured.

## Free-tier constraints
OCI documents Always Free Ampere A1 at up to 2 OCPUs and 12 GB RAM total, plus up to 200 GB block volume and 20 GB object storage, subject to home-region capacity and account eligibility. Idle compute instances may be reclaimed. Account registration commonly requires a mobile number and credit card for identity verification; Oracle states the card is not charged unless the account is upgraded. Choose the home region carefully; resources must be provisioned there. Verify current eligibility and capacity in the OCI console before creating resources.

## Provisioning checklist
1. Create an OCI Free Tier account at https://www.oracle.com/cloud/free/ . Do not share card details or passwords in ChatGPT.
2. Choose a home region with available Always Free Ampere capacity. Create an Ubuntu 24.04 VM.Standard.A1.Flex instance with 2 OCPUs and 12 GB RAM (or smaller if required), using an SSH public key you control.
3. Attach an Always Free boot/block volume. Reserve a public IPv4 address if available.
4. In the VCN security list / NSG, allow inbound TCP 22 only from your own IP, and TCP 80/443 from the internet. Do not expose 5432, 6379, 8080 or SSH to the public internet.
5. Create a private OCI Object Storage bucket. Create a Customer Secret Key for S3 compatibility. Configure bucket and credentials only in the VM .env file.
6. Point a domain DNS A record to the VM public IP. Cloudflare Free DNS/proxy may be used if you own the domain. Caddy will issue and renew TLS certificates automatically after DNS resolves and ports 80/443 are reachable.
7. Clone the repository branch and deploy:
   ```bash
   git clone --branch develop/camera-and-pages https://github.com/samertts/Babylon-Health-ID.git
   cd Babylon-Health-ID
   cp deploy/oracle/.env.example .env
   chmod 600 .env
   nano .env
   docker compose -f docker-compose.oracle.yml up -d --build
   docker compose -f docker-compose.oracle.yml ps
   docker compose -f docker-compose.oracle.yml logs --tail=100 app caddy
   ```
8. Verify https://YOUR_DOMAIN/employee and https://YOUR_DOMAIN/admin/login. Use the initial admin credentials configured in .env. Change them immediately after first login and enable MFA at the identity layer before real use.
9. Set up encrypted automated PostgreSQL backups to a separate location and test restoration. Object Storage bucket versioning/retention and lifecycle rules must be configured. Monitor disk, RAM, CPU, certificate renewal, backups and uptime.

## Operational notes
- OCI object storage is S3-compatible. Use the namespace compatibility endpoint shown in the OCI console and a Customer Secret Key, not the OCI account password.
- Do not commit .env, SSH private keys, employee roster, ID card images, staff photos, database dumps, or admin password hashes.
- Current app bootstrap creates the initial system admin from environment variables only when no administrator exists. Do not change these credentials after the first DB bootstrap expecting the existing account to be reset automatically.
- This single-VM free deployment is a low-cost pilot, not a 99.9% SLA or a safe production guarantee. It has no high availability, no separate database host, and limited backup/storage budgets. For official production with national identifiers and staff photographs, obtain institutional approval, data residency/legal review, a separate backup target, monitoring/incident response, and an approved provider contract. Do not start real badge issuance on the free VM before that gate.
- OCR matching is not proof of ID authenticity or of the camera operator's identity. Administrative approval remains mandatory.

## Cloudflare optional edge
Cloudflare Free can proxy the owned domain and provide DNS/TLS/WAF controls. Do not route OCR processing itself to a Workers Free function. Workers Free currently allows 100,000 requests/day and 10 ms CPU per invocation; D1 Free is limited to 500 MB per database and 5 GB account-wide. Those quotas are not a reliable sole production data layer for this workflow.
