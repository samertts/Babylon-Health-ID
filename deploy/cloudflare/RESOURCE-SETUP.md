# إعداد موارد Cloudflare المجانية وتهيئة مسؤول النظام

هذه التعليمات تطابق الكود الحالي. لا تفعّل R2 ولا تدخل بطاقة دفع. التخزين المستخدم للصور هو Workers KV الموجود لديك.

## 1. الموارد المطلوبة

الموجود حسب إعدادات لوحة التحكم:
- D1 database: `babylon-health-id-db`
- KV namespace: `BABYLON_HEALTH_FILES`

## 2. تأكد من Bindings في Worker

افتح Cloudflare Dashboard → Workers & Pages → `babylon-health-id` → Settings → Bindings.

يجب أن تظهر هذه الروابط:
- D1 database: Variable name = `DB`, resource = `babylon-health-id-db`.
- KV namespace: Variable name = `BABYLON_HEALTH_FILES`, resource = namespace الموجود `BABYLON_HEALTH_FILES`.

إذا كان اسم Binding للـKV مختلفاً، عدّل الاسم إلى `BABYLON_HEALTH_FILES` أو غيّر الكود وفق الاسم؛ لا تضف R2. احفظ الإعدادات ثم أعد النشر بعد دمج التغيير.

### فصل Production عن Preview

- موارد الجذر في `wrangler.toml` مخصصة للإنتاج: D1 باسم `babylon-health-id-db` وKV الإنتاج.
- بيئة Preview المسماة تستخدم Worker `babylon-health-id-preview` وD1 `babylon-health-id-preview-v1` وKV `babylon-health-files-preview-v1`.
- D1 Preview ID: `6cbec402-c018-4c2a-992c-e16942cf7a94`.
- KV Preview ID: `0abe74f1ebeb48cc8dc5b6734891a381`.
- لا تنسخ معرّفات Preview إلى موارد الجذر. ولا تستخدم قاعدة الإنتاج لاختبارات Preview.
- إعداد `env.preview` يخص بيئة النشر المسماة التي نستعملها عبر `wrangler deploy --env preview`.
- أمر النشر هو `npx wrangler deploy --env preview`، وليس `npx wrangler preview`.
- موارد `env.preview` منفصلة عن Production، ويختبر `tests/test_worker_binding_isolation.py` اختلاف معرفات D1 وKV.
- لا تُنشئ R2 أو مورداً مدفوعاً ضمن هذه التهيئة دون موافقة صريحة.

## 3. تطبيق مخطط D1 بأمان

هذه الخطوات مخصصة لقاعدة Preview مرشحة نظيفة فقط، وليست إذناً بتغيير Production. لا تفتح قاعدة `babylon-health-id-db` الإنتاجية ولا تطبق عليها migrations ضمن أعمال التطوير. استخدم قاعدة `babylon-health-id-staging` بعد تسوية baseline أو قاعدة D1 مرشحة جديدة منفصلة. خذ نسخة احتياطية قبل أي تغيير، وافحص الجداول وسجل الترحيلات؛ لا تنفذ ملفاً سبق تطبيقه.

طبّق الملفات غير المطبقة فقط وبالترتيب:
1. `migrations/0001_initial.sql` — المخطط الأساسي، على قاعدة فارغة فقط.
2. `migrations/0002_badge_identity_phone.sql` — رقم الهاتف ورقم الباج وتاريخ النفاذ.
3. `migrations/0003_badge_condition.sql` — حالات سليم/تالف/مفقود/مستبدل.
4. `migrations/0004_push_subscriptions.sql` — إنشاء سجل اشتراكات الإشعارات القديم (FID).
5. `migrations/0005_fcm_registration_tokens.sql` — ترقية الأعمدة إلى رموز FCM الحقيقية وتعطيل تسجيلات FID القديمة كي يعيد كل جهاز التسجيل.
6. `migrations/0006_badge_replacement_workflow.sql` — ربط طلب الاستبدال بالباج الأصلي.
7. `migrations/0007_replacement_approval_semantics.sql` — عدم إبطال الباج القديم نهائياً إلا بعد اعتماد البديل، والسماح بإعادة الطلب بعد الرفض.
8. `migrations/0008_badge_integrity_guards.sql` — فرض طلب واحد قيد الانتظار لكل موظف، ومنع إصدار أكثر من باج فعال للموظف.
9. `migrations/0009_user_permissions.sql` — جدول الصلاحيات المفوضة للمستخدمين.
10. `migrations/0010_phase_two_employee_data.sql` — بيانات مصدر الموظف، دفعات الاستيراد المرحلية، وسجل تاريخ التعيين.
11. `migrations/0011_org_hierarchy_integrity.sql` — فرض تسلسل القطاع ← الشعبة ← المركز الصحي ← الوحدة ومنع التعيينات غير الصالحة.

طبّق الملفات غير المطبقة بالترتيب بعد نسخة احتياطية؛ لا تعدّل أو تعِد تشغيل migration سبق تطبيقه.

قبل تطبيق migration 0008، افحص التكرارات في قاعدة البيانات المستهدفة: الطلبات المعلقة المكررة لكل موظف، والباجات الفعالة المتعددة لكل موظف. عالج أي تعارض يدوياً بعد أخذ نسخة احتياطية. إنشاء الفهرس الفريد سيفشل عمداً إذا وجدت طلبات معلقة مكررة؛ لا تحذف سجلات عشوائياً.

لا تعِد تنفيذ أي migration سبق تطبيقه. أوامر ALTER TABLE ليست قابلة لإعادة التنفيذ بأمان. سجّل رقم كل migration وتاريخ تطبيقه. قاعدة Staging الحالية احتوت جداول موجودة مع سجل d1_migrations فارغاً عند آخر فحص؛ لا تطبق 0001–0011 عليها عشوائياً. راجع docs/PHASE2-RELEASE-GATE.md واستخدم قاعدة مرشحة نظيفة إلى حين تسوية baseline.

تحقق من وجود الجداول الأساسية، ومن الأعمدة:
- `employees.phone_number`
- `badge_requests.badge_number`
- `badge_requests.valid_until`
- `badge_requests.badge_condition`
- `badge_requests.condition_note`
- `badge_requests.condition_updated_at`

وتحقق من وجود الفهرس الفريد `idx_badge_requests_number` لضمان عدم تكرار رقم الباج.

## 4. الأسرار ومتغيرات Firebase

من Worker `babylon-health-id-preview` → Settings → Variables and Secrets، أضف القيم الخاصة ببيئة Preview فقط. لا تنسخ أسرار Production إلى Preview.

### Encrypted Secrets المطلوبة

- `BOOTSTRAP_SECRET`: سر bootstrap عشوائي مستقل لا يقل عن 32 بايت.
- `NATIONAL_ID_PEPPER`: pepper مستقل لا يقل عن 32 بايت.
- `ADMIN_MFA_ENCRYPTION_KEY`: مفتاح مستقل لا يقل عن 32 بايت لتشفير أسرار MFA؛ لا تعِد استخدام أي مفتاح آخر.
- `FCM_SERVICE_ACCOUNT_JSON`: ملف Firebase service-account JSON لإرسال FCM؛ لا يُرفع إلى GitHub.
- `PUSH_TOKEN_ENCRYPTION_KEY`: مفتاح مستقل لا يقل عن 32 بايت لتشفير رموز الأجهزة.

اختياري عند تدوير مفاتيح FCM:
- `PUSH_TOKEN_ENCRYPTION_KEY_V2`: مفتاح مستقل لا يقل عن 32 بايت.
- `PUSH_TOKEN_ENCRYPTION_ACTIVE_VERSION`: يظل `legacy` حتى تهيئة v2 والتحقق من جميع السجلات.

### متغيرات Firebase Web العامة

- `FIREBASE_API_KEY`
- `FIREBASE_AUTH_DOMAIN`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_MESSAGING_SENDER_ID`
- `FIREBASE_APP_ID`
- `FIREBASE_VAPID_KEY`
- `FIREBASE_MEASUREMENT_ID` (اختياري للتحليلات)

هذه القيم تُؤخذ من إعدادات تطبيق Firebase Web الصحيح. ملف Service Account ومفاتيح التشفير تبقى Encrypted Secrets. استخدم مشروع Firebase منفصلاً لبيئة Preview.

### GitHub Actions — صلاحيات النشر

في GitHub Environment `babylon-health-id-preview`:
- `CLOUDFLARE_API_TOKEN`: Cloudflare Workers Editor، لحزم ونشر Worker Preview.
- `CLOUDFLARE_D1_API_TOKEN`: Account D1: Edit، لتطبيق migrations على D1 Preview فقط.

يجب أن يكون كلا الرمزين محدوداً إلى حساب Cloudflare المطلوب. لا تضف Zone DNS أو صلاحيات Production. لا ترسل أي رمز في المحادثة. فشل Cloudflare API 7403 يعني أن الرمز غير مخوّل لعملية D1 أو لا يملك D1: Edit.

القيم الحالية في Preview تحتاج إلى استكمال Firebase وMFA؛ لا يُعلن FCM أو MFA جاهزاً قبل تهيئة هذه المتغيرات واختبارها فعلياً.

التفاصيل في `docs/PUSH-NOTIFICATIONS-SETUP.md`. لا ترسل ملف Service Account أو مفاتيح التشفير في المحادثة.

## 5. إنشاء مسؤول النظام الأول

إنشاء المسؤول الأول يحتاج فقط إلى:
- قاعدة D1 جاهزة بجميع الجداول المطلوبة.
- سر `BOOTSTRAP_SECRET` بطول 32 حرفاً على الأقل.
- أن يكون جدول `users` فارغاً.

لا يعتمد إنشاء المسؤول أو تسجيل دخوله على `NATIONAL_ID_PEPPER` أو KV؛ فهما مطلوبان لاحقاً لمطابقة هوية الموظفين وتخزين الصور والتصاميم. يستخدم تحديد محاولات الدخول مفتاحاً مشتقاً من `BOOTSTRAP_SECRET` حتى لا تتعطل إدارة النظام عند إعداد أسرار التحقق لاحقاً.

### توليد سر قوي على Windows PowerShell 5.1

نفّذ الكتلة التالية مرتين، واحفظ كل نتيجة في مكان آمن باسم مختلف. لا ترسل القيم في المحادثة ولا تضعها في GitHub:

```powershell
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = New-Object byte[] 48
$rng.GetBytes($bytes)
[Convert]::ToBase64String($bytes)
$rng.Dispose()
```

استخدم نتيجة أولى لـ `BOOTSTRAP_SECRET` ونتيجة ثانية مستقلة لـ `NATIONAL_ID_PEPPER`. لا تستخدم `[RandomNumberGenerator]::GetBytes()` لأنها غير مدعومة بهذه الصيغة في Windows PowerShell 5.1.

### حفظ الأسرار حسب البيئة

في Cloudflare Worker → Settings → Variables and Secrets:
- اختر **Previews Base** وأضف `BOOTSTRAP_SECRET` و`NATIONAL_ID_PEPPER` كـEncrypted Secrets لبيئة Preview.
- اختر **Production** وأضف القيم المستقلة الخاصة بالإنتاج كـEncrypted Secrets.
- بعد الحفظ، أعد نشر Preview حتى يلتقط الإصدار الجديد إعدادات البيئة. لا تستخدم سر Preview في Production أو العكس.

### إنشاء الحساب

افتح واجهة Preview نفسها، وأدخل:
- اسم المستخدم: `systemadmin`
- الاسم الظاهر: `مسؤول منصة الهويات الوظيفية`
- كلمة مرور فريدة لا تقل عن 14 حرفاً.
- قيمة `BOOTSTRAP_SECRET` الخاصة ببيئة Preview في حقل سر التهيئة.

لا تشارك كلمة المرور أو السر في المحادثة. لا تنفذ الطلب على Production أثناء الاختبار. يعمل Bootstrap مرة واحدة فقط عندما يكون جدول `users` فارغاً.

## 6. التحقق بعد نشر Preview

نفّذ هذه الاختبارات على Preview فقط وببيانات اصطناعية. لا تنفذ bootstrap أو عمليات تحقق على Production أثناء التطوير.

- افتح `/api/health`: يجب أن تكون `status: "ok"` و`database: true` و`database_schema_ready: true` و`private_storage: true` و`mode: "ready"`. إذا أعاد `503` فراجع ربط D1 وKV وتطبيق جميع migrations.
- سجّل الدخول بمسؤول النظام.
- أنشئ حساب مدير الموارد البشرية.
- أضف موظفاً تجريبياً ببيانات وهمية، ثم اختبر مطابقة الاسم والرقم الوطني.
- اختبر رفع صورة اختبار غير شخصية، معاينتها من حساب مسؤول النظام، ثم حذف بيانات الاختبار.
- اختبر اعتماد طلب وطباعة الباج التجريبي.
- لا تستخدم سجلات موظفين حقيقية قبل موافقة الدائرة.

## 7. حدود الخطة المجانية

Cloudflare Workers KV Free حالياً: 1 GB تخزين، 100,000 قراءة/يوم، 1,000 كتابة/يوم، وحجم قيمة أقصى 25 MiB. هذه الحدود تتغير؛ راجع صفحة Cloudflare الرسمية. KV ذو اتساق نهائي وقد يتأخر ظهور الملفات عبر المواقع الجغرافية. لذلك اعتبره تخزيناً تجريبياً منخفض الحجم فقط. لا توجد ضمانات SLA مؤسسية ولا تأكيد بأن البيانات مخزنة داخل العراق.

## 8. بوابات إطلاق الإنتاج

قبل اعتماد النظام رسمياً يجب إضافة/اختبار CAPTCHA، وتقوية تحديد المحاولات، وإعداد نسخ احتياطية واستعادة لـD1، وإدارة دورة حياة الملفات والحذف، واختبار أمني شامل، واختبار OCR على عينات مصرح بها، وموافقة أمن المعلومات والشؤون القانونية لدى الجهة المخولة في قطاع الهاشمية للرعاية الصحية الأولية. نجاح CI أو dry-run لا يعني أن الخدمة اجتازت اختباراً حياً.
