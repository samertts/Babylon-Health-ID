-- Dynamic RBAC and employee registry quality review.
-- Legacy users.role remains intact for backward compatibility; role assignments
-- are additive and never grant system_admin or users.manage.
CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  system_managed INTEGER NOT NULL DEFAULT 0 CHECK(system_managed IN (0,1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS role_permissions (
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL,
  granted_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(role_id,permission_key)
);
CREATE TABLE IF NOT EXISTS user_role_assignments (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES roles(id),
  assigned_by TEXT REFERENCES users(id),
  assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_user_role_assignments_role ON user_role_assignments(role_id);
CREATE TABLE IF NOT EXISTS employee_registry_reviews (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  issue_code TEXT NOT NULL CHECK(issue_code IN ('missing_phone','missing_job_title','missing_org_unit','duplicate_employee_number','duplicate_national_id','duplicate_normalized_name','org_reference_mismatch')),
  severity TEXT NOT NULL CHECK(severity IN ('info','warning','critical')),
  details_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','dismissed')),
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(employee_id,issue_code,status)
);
CREATE INDEX IF NOT EXISTS idx_employee_registry_reviews_status ON employee_registry_reviews(status,issue_code);
INSERT OR IGNORE INTO roles(id,code,name,description,system_managed) VALUES
 ('role-hr-manager','hr_manager','مدير الموارد البشرية','إدارة سجل الموظفين ضمن النطاق المحدد',1),
 ('role-female-affairs','female_affairs_officer','مسؤولة شؤون الموظفات','متابعة شؤون الموظفات ضمن نطاق المؤسسات المحدد',1),
 ('role-badge-reviewer','badge_reviewer','مدقق طلبات الباج','مراجعة واعتماد الطلبات ضمن النطاق',1),
 ('role-badge-printer','badge_printer','مسؤول طباعة الباج','طباعة الباجات وتأكيدها ضمن النطاق',1),
 ('role-org-manager','org_manager','مدير الهيكل التنظيمي','إدارة الهيكل التنظيمي',1),
 ('role-design-manager','design_manager','مدير التصاميم','إدارة التصاميم والشعار',1),
 ('role-auditor','auditor','مدقق النظام','قراءة سجلات التدقيق',1),
 ('role-statistics-viewer','statistics_viewer','عارض الإحصائيات','عرض المؤشرات غير الشخصية',1);
INSERT OR IGNORE INTO role_permissions(role_id,permission_key) VALUES
 ('role-hr-manager','employees.read'),('role-hr-manager','employees.write'),('role-hr-manager','org.read'),
 ('role-female-affairs','employees.read'),('role-female-affairs','requests.read'),
 ('role-badge-reviewer','requests.read'),('role-badge-reviewer','requests.review'),
 ('role-badge-printer','requests.read'),('role-badge-printer','requests.print'),
 ('role-org-manager','org.read'),('role-org-manager','org.write'),
 ('role-design-manager','designs.read'),('role-design-manager','designs.write'),('role-design-manager','branding.write'),
 ('role-auditor','audit.read'),('role-statistics-viewer','stats.read');
INSERT OR IGNORE INTO user_role_assignments(user_id,role_id)
 SELECT id,'role-hr-manager' FROM users WHERE role='hr_manager';
