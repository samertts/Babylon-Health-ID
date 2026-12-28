# Architecture and hosting decision

## GitHub Pages
GitHub Pages is used only for the static project landing page and public documentation. It cannot execute Flask/Python routes, OCR, SQLite, session authentication, file uploads to a private backend, or admin approvals.

## Application backend
The existing Flask application remains a separate service. A production deployment requires a Python-capable host, persistent PostgreSQL storage, private object storage or controlled file retention, HTTPS, secrets management, backups, rate limiting, and an approved data-processing location.

## Data protection
Do not submit real national ID images, national numbers, employee rosters, or employee portraits to the GitHub Pages demo. Do not place production secrets or real staff data in this repository.

## Pages URL
https://samertts.github.io/Babylon-Health-ID/

## Production readiness
The repository is a development baseline, not a production deployment. Camera capture must be tested on actual Android and iOS devices. OCR must be validated using authorized Iraqi ID samples. Employee identity matching is not proof that the person holding the phone is the employee.
