# Cloudflare Preview deployment

The Preview Worker is a separate environment. It must never use Production D1 or Production KV.

## Expected bindings

- Worker: `babylon-health-id-preview`
- D1: `babylon-health-id-preview-v1` (`6cbec402-c018-4c2a-992c-e16942cf7a94`)
- KV: `babylon-health-files-preview-v1` (`0abe74f1ebeb48cc8dc5b6734891a381`)
- Configuration source: `wrangler.toml`, environment `preview`

## Deployment

The `Deploy isolated Preview` workflow deploys only with:

```sh
npx wrangler@4.177.0 deploy --env preview
```

It requires the repository Actions secret `CLOUDFLARE_API_TOKEN` with the minimum Cloudflare permissions needed to update the Preview Worker and bind the isolated D1/KV resources. The token value must never be committed or printed.

The workflow does not run D1 migrations and does not deploy Production. Apply migrations to Preview separately only after validating the migration sequence and the target database ID.

## Acceptance checks after deployment

1. Confirm the deployed Preview Worker references the expected D1 and KV IDs above.
2. Confirm the Preview D1 migration ledger includes migrations `0001` through `0013`.
3. Check `/api/health` and `/api/setup/status` on the Preview hostname.
4. Exercise admin login, scoped HR permissions, employee validation, organization import, OCR, and badge preview using synthetic data only.
5. Confirm API responses and personal employee data are not cached by the service worker.
6. Do not use real national IDs or employee photos in Preview tests.

A successful Wrangler deployment is not a substitute for physical camera, OCR accuracy, or printer calibration tests.
