# Final Phase 2 Chunked Import CI Validation

This branch is a validation-only copy of the current release integration candidate. The application changes are in the base release branch; this document triggers the repository's full pull-request validation workflow.

The import lifecycle supports up to 1,000 rows per source file while processing no more than 10 rows per Worker request. The batch is resumable, uses a client-generated idempotency key, records source row numbers, and cannot accept late writes after finalization or cancellation.

The required checks are the full SQL migration replay, schema and trigger tests, delegated permission tests, Worker/PWA syntax checks, and Wrangler dry-run checks. This PR must not be deployed or merged into main; it exists only to record validation of the release candidate.
