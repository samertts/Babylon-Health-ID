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
INSERT OR IGNORE INTO role_permissions(role_id,permission_key) VALUES
  ('role-badge-operator','requests.read'),
  ('role-badge-operator','requests.review'),
  ('role-badge-operator','requests.print'),
  ('role-badge-operator','badges.condition');
