CREATE TABLE IF NOT EXISTS employee_notifications (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('badge.approved','badge.rejected','badge.ready_for_pickup')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  related_request_id TEXT REFERENCES badge_requests(id) ON DELETE SET NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_employee_notifications_employee_created
  ON employee_notifications(employee_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_employee_notifications_unread
  ON employee_notifications(employee_id, read_at, created_at DESC);

-- Backfill current badge decisions so employees can see already-completed
-- approval, rejection, and print states after their first identity re-verification.
INSERT OR IGNORE INTO employee_notifications
  (id,employee_id,event_type,title,body,related_request_id,dedupe_key,created_at)
SELECT
  lower(hex(randomblob(16))),
  employee_id,
  CASE WHEN status='printed' THEN 'badge.ready_for_pickup'
       WHEN status='approved' THEN 'badge.approved'
       ELSE 'badge.rejected' END,
  CASE WHEN status='printed' THEN 'الباج جاهز للاستلام'
       WHEN status='approved' THEN 'تمت الموافقة على طلب الباج'
       ELSE 'تحديث طلب الباج' END,
  CASE WHEN status='printed' THEN 'تم تسجيل إصدار الباج. يرجى مراجعة الإدارة لاستلامه.'
       WHEN status='approved' THEN 'تمت الموافقة على طلبك. راجع المنصة لاستكمال إجراءات استلام الباج.'
       ELSE COALESCE(NULLIF(review_note,''),'تعذر قبول طلب الباج. راجع المنصة أو إدارة الموارد البشرية.') END,
  id,
  CASE WHEN status='printed' THEN 'badge.ready_for_pickup:'||id
       WHEN status='approved' THEN 'badge.approved:'||id
       ELSE 'badge.rejected:'||id END,
  COALESCE(reviewed_at,submitted_at,CURRENT_TIMESTAMP)
FROM badge_requests
WHERE status IN ('approved','printed','rejected');
