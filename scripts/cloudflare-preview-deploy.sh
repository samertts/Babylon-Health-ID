#!/usr/bin/env bash
set -euo pipefail

# Deploy only to the named, isolated Preview environment.
# Never run this script against production bindings.
npx --yes wrangler@4.177.0 deploy --env preview
