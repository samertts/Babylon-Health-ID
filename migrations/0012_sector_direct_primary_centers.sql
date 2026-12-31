-- Allow primary health centers to report directly to the sector (division-level).
-- Preserve division -> sector, center -> division/sector, and unit -> center.
DROP TRIGGER IF EXISTS trg_org_units_insert_parent;
DROP TRIGGER IF EXISTS trg_org_units_update_parent;

CREATE TRIGGER trg_org_units_insert_parent
BEFORE INSERT ON org_units
BEGIN
  SELECT CASE
    WHEN NEW.kind='sector' AND NEW.parent_id IS NOT NULL
      THEN RAISE(ABORT,'sector_cannot_have_parent')
    WHEN NEW.kind<>'sector' AND NEW.parent_id IS NULL
      THEN RAISE(ABORT,'parent_required')
    WHEN NEW.parent_id IS NOT NULL AND NOT EXISTS(
      SELECT 1 FROM org_units p
      WHERE p.id=NEW.parent_id AND p.active=1
        AND ((NEW.kind='division' AND p.kind='sector')
          OR (NEW.kind='center' AND p.kind IN ('division','sector'))
          OR (NEW.kind='unit' AND p.kind='center'))
    ) THEN RAISE(ABORT,'invalid_org_parent')
    WHEN EXISTS(
      SELECT 1 FROM org_units sibling
      WHERE sibling.kind=NEW.kind AND sibling.parent_id IS NEW.parent_id
        AND lower(trim(sibling.name))=lower(trim(NEW.name))
    ) THEN RAISE(ABORT,'duplicate_org_sibling')
  END;
END;

CREATE TRIGGER trg_org_units_update_parent
BEFORE UPDATE OF parent_id,kind,name,active ON org_units
BEGIN
  SELECT CASE
    WHEN NEW.kind='sector' AND NEW.parent_id IS NOT NULL
      THEN RAISE(ABORT,'sector_cannot_have_parent')
    WHEN NEW.kind<>'sector' AND NEW.parent_id IS NULL
      THEN RAISE(ABORT,'parent_required')
    WHEN NEW.parent_id=NEW.id
      THEN RAISE(ABORT,'org_cycle')
    WHEN NEW.parent_id IS NOT NULL AND NOT EXISTS(
      SELECT 1 FROM org_units p
      WHERE p.id=NEW.parent_id AND p.active=1
        AND ((NEW.kind='division' AND p.kind='sector')
          OR (NEW.kind='center' AND p.kind IN ('division','sector'))
          OR (NEW.kind='unit' AND p.kind='center'))
    ) THEN RAISE(ABORT,'invalid_org_parent')
    WHEN EXISTS(
      WITH RECURSIVE descendants(id) AS (
        SELECT id FROM org_units WHERE parent_id=NEW.id
        UNION ALL
        SELECT child.id FROM org_units child JOIN descendants d ON child.parent_id=d.id
      )
      SELECT 1 FROM descendants WHERE id=NEW.parent_id
    ) THEN RAISE(ABORT,'org_cycle')
    WHEN EXISTS(
      SELECT 1 FROM org_units sibling
      WHERE sibling.id<>NEW.id AND sibling.kind=NEW.kind
        AND sibling.parent_id IS NEW.parent_id
        AND lower(trim(sibling.name))=lower(trim(NEW.name))
    ) THEN RAISE(ABORT,'duplicate_org_sibling')
    WHEN NEW.active=0 AND EXISTS(
      SELECT 1 FROM org_units child WHERE child.parent_id=NEW.id AND child.active=1
    ) THEN RAISE(ABORT,'active_child_exists')
    WHEN NEW.active=0 AND EXISTS(
      SELECT 1 FROM employees e WHERE e.org_unit_id=NEW.id AND e.active=1
    ) THEN RAISE(ABORT,'active_employee_assigned')
  END;
END;
