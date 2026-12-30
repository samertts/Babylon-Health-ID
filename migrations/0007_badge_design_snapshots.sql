-- Preserve the exact approved design assets selected when a badge request is created.
ALTER TABLE badge_requests ADD COLUMN design_name_snapshot TEXT;
ALTER TABLE badge_requests ADD COLUMN design_front_key_snapshot TEXT;
ALTER TABLE badge_requests ADD COLUMN design_back_key_snapshot TEXT;

UPDATE badge_requests
SET design_name_snapshot=(SELECT name FROM badge_designs d WHERE d.id=badge_requests.design_id),
    design_front_key_snapshot=(SELECT front_key FROM badge_designs d WHERE d.id=badge_requests.design_id),
    design_back_key_snapshot=(SELECT back_key FROM badge_designs d WHERE d.id=badge_requests.design_id)
WHERE design_id IS NOT NULL;
