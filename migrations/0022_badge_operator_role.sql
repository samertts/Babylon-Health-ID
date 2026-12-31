-- Dedicated badge-processing role. The role is system-managed and may not
-- be edited through the dynamic role editor. Every permission still requires
-- an explicit organization scope in user_permission_scopes.
INSERT OR IGNORE INTO roles(id,code,name,description,system_managed,active)
VALUES(
  'role-badge-operator',
  'badge_operator',
  'مسؤول إصدار الباج',
  'مراجعة وطباعة الباجات وتحديث حالتها ضمن نطاق تنظيمي محدد',
  1,
  1
);
UPDATE roles
SET name='مسؤول إصدار الباج',
    description='مراجعة وطباعة الباجات وتحديث حالتها ضمن نطاق تنظيمي محدد',
    system_managed=1,
    active=1
WHERE code='badge_operator';

DELETE FROM role_permissions
WHERE role_id=(SELECT id FROM roles WHERE code='badge_operator');

INSERT OR IGNORE INTO role_permissions(role_id,permission_key) VALUES
  ((SELECT id FROM roles WHERE code='badge_operator'),'requests.read'),
  ((SELECT id FROM roles WHERE code='badge_operator'),'requests.review'),
  ((SELECT id FROM roles WHERE code='badge_operator'),'requests.print'),
  ((SELECT id FROM roles WHERE code='badge_operator'),'badges.condition');
