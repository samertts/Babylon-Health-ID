# Phase 2 Chunked Import CI Validation

This validation branch is based on the Phase 2 release candidate and exists only to run the full repository CI workflow against the resumable import implementation.

The import design permits up to 1,000 source rows per file but processes at most 10 rows per Worker request. A batch remains in `preparing` while chunks are uploaded, can resume after a transient request failure, and moves to `staged` only after all source rows have arrived. Approval remains a separate action.

The workflow must validate:
- SQL replay from an empty SQLite database, including expression indexes over staged JSON payloads.
- Preparing → staged → approved/cancelled lifecycle constraints.
- Idempotent chunk retry behavior and source-row uniqueness.
- Worker and PWA JavaScript syntax.
- Existing badge, authentication, permissions, and organizational hierarchy regression tests.
- Wrangler preview and production dry-run configuration.

This PR must not be deployed. It is a CI-only validation request; the release candidate remains separate from `main`.
