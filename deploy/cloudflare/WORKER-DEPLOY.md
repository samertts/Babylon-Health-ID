# Babylon Health ID – Cloudflare Worker static pilot

Cloudflare's latest build log clones this source repository: https://github.com/samertts/Babylon-Health-ID. Therefore the Worker deployment files live on this repository's default branch, not only in the generated mirror repository.

## Deploy settings
- Build command: leave empty.
- Deploy command: `npx wrangler deploy`.
- Preview command: leave empty.
- Root directory: `/`.
- `wrangler.toml` configures `src/index.js` and `public/` as the static asset directory.

The Worker responds to `/api/health` and serves the informational Arabic page.

## Not an operational badge system yet
The employee verification flow, browser OCR, D1 data API, private R2 storage, HR-only permissions, system administrator functions, and badge issuance have not been migrated or enabled on this Worker. Do not submit real staff data or national ID photos. Complete migration and security verification first.
