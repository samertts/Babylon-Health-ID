-- Record the workplace selected for each badge request and distinguish
-- one-time employee verification tokens by their intended operation.
-- Existing rows remain valid: workplace falls back to the employee registry
-- and all existing verification tokens are badge-request tokens.
ALTER TABLE badge_requests
  ADD COLUMN workplace_org_unit_id TEXT REFERENCES org_units(id);

ALTER TABLE verification_tokens
  ADD COLUMN purpose TEXT NOT NULL DEFAULT 'badge_request'
  CHECK (purpose IN ('badge_request','portrait_update'));

CREATE INDEX IF NOT EXISTS idx_badge_requests_workplace
  ON badge_requests(workplace_org_unit_id, status);
