# Phase 2 CI Validation Record

This document exists to trigger and retain a pull-request validation run against the release integration branch.

The validation target includes the Phase 2 employee registry, staged Excel import workflows, strict organizational hierarchy guards, assignment history, and the existing badge issuance workflows.

Required checks are defined in `.github/workflows/worker-validation.yml`:

- Worker and PWA JavaScript syntax.
- Full SQLite migration replay from an empty database.
- Schema, index, trigger, and foreign-key integrity tests.
- Existing authentication, badge, permission, and PWA regression tests.
- Wrangler preview and production dry-run validation.

A green run is necessary but not sufficient for deployment. The existing Cloudflare Staging D1 migration baseline remains unresolved and must be replaced by a clean candidate database before any remote migration is applied. Production is not part of this validation branch.
