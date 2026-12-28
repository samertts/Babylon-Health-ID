# Deployment checklist

This app is a backend service, not a GitHub Pages app. Build from repository root using backend/Dockerfile. Configure: BHI_SECRET_KEY, BHI_ADMIN_USERNAME, BHI_ADMIN_PASSWORD_HASH, DATABASE_URL (PostgreSQL), BHI_PRIVATE_STORAGE (persistent private disk), BHI_HTTPS=1, TESSERACT_LANG=ara+eng, RATELIMIT_STORAGE_URI (Redis in production). Install and verify Tesseract Arabic/English trained data.

Before production: use managed PostgreSQL with backups, persistent encrypted private object storage, TLS, Redis-backed rate limits, reverse-proxy request limits, monitoring, security headers, administrator MFA or institutional SSO, malware scanning, data retention schedule, documented incident response, and written approval from the health directorate/privacy/security officers. The current photo store is a private local disk path; for multi-instance production it must be replaced by private object storage. Do not use ephemeral free web hosting for real employee data. Free tiers can sleep, delete local files, or have quota limits.

Generate admin password hash: python -c "from werkzeug.security import generate_password_hash; print(generate_password_hash('REPLACE_WITH_STRONG_PASSWORD'))". Never commit the generated hash or secrets to Git.
