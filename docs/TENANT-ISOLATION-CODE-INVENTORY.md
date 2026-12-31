# جرد فجوات عزل المؤسسات قبل تنفيذ Multi-Tenant

**التاريخ:** 2026-12-31  
**الفرع:** `audit/tenant-isolation-inventory-2026-12-31`  
**الحالة:** جرد أولي موثق من المخطط ومساعدات الصلاحيات واختبارات العقود؛ ليس تنفيذ عزل مؤسسات ولا تصريحاً بتشغيل جهات إضافية.

## 1. النتيجة التنفيذية

النظام الحالي يدعم تفويض مسؤول HR ضمن نطاق شجرة `org_units` عبر `user_permission_scopes`، لكنه لا يطبق حدود tenant مستقلة. لا يجوز تسجيل مؤسسة جديدة أو فتح تبادل بين مؤسسات اعتماداً على هذه الصلاحيات وحدها.

**قرار أمني:** لا نضيف `tenant_id` إلى جدول واحد ولا ننفذ backfill افتراضياً. أي نشر جزئي قد يعطي انطباعاً زائفاً بالعزل بينما تبقى استعلامات أخرى عابرة للمؤسسات.

## 2. ضوابط موجودة ومثبتة في الشيفرة

- `hasScopedPermission` يتحقق من صلاحية المستخدم ومن كون وحدة المورد ضمن الشجرة التنظيمية الممنوحة له.
- الحسابات ذات دور `hr_manager` محصورة في `employees.read`, `employees.write`, و`org.read`.
- إدارة نطاقات الصلاحيات عبر مسار إداري مخصص ومقيد بدور `system_admin`.
- `user_permission_scopes` يفرض مفاتيح أجنبية وقيود uniqueness.
- اختبارات العقود الحالية تتحقق من تقييد عمليات الموظفين وعرض الشجرة التنظيمية بحسب النطاق.
- إعدادات Wrangler تفصل D1 وKV الخاصين بـ Preview عن Production.

هذه الضوابط مفيدة لكنها تمثل **organizational scoping داخل قاعدة واحدة** وليست tenant isolation.

## 3. فجوات مؤكدة في مخطط قاعدة البيانات

| المجال | الوضع الحالي | الأثر عند تعدد المؤسسات |
|---|---|---|
| users / sessions | الحساب لا يحمل tenant أو عضوية مؤسسة مستقلة | لا توجد حدود ملكية حساب واضحة |
| org_units | لا يوجد tenant_id؛ parent_id يشير إلى org_units عامة | لا يمكن منع ربط عقدة بمؤسسة أخرى بقاعدة البيانات |
| employees | لا يوجد tenant_id؛ employee_number وnational_id_hash فريدان عالمياً | تعارض أرقام بين مؤسسات، واستعلامات تحقق عابرة للمؤسسات |
| user_permissions | التفويض مرتبط بالمستخدم والمفتاح فقط | لا يوجد حد مؤسسة في سجل المنح |
| user_permission_scopes | النطاق مرتبط بوحدة تنظيمية دون tenant | يعتمد على سلامة org tree وحدها |
| badge_designs | لا يوجد tenant_id | التصاميم قد تصبح مشتركة عالمياً دون قصد |
| badge_requests | لا يوجد tenant_id؛ يعتمد على employee_id | يحتاج تحققاً متسلسلاً من ملكية الموظف |
| settings | المفتاح primary key عالمي | لا يمكن تخصيص إعدادات وشعار كل مؤسسة بأمان |
| audit_logs | لا يوجد tenant_id صريح | يصعب فرض عزل سجلات التدقيق والتقارير |
| verification_tokens / push subscriptions | ترتبط بالموظف دون tenant | يجب ربط الوصول بملكية الموظف ومؤسسته |
| import batches / rows | لا يظهر حد tenant في المخطط الحالي | خطر استيراد أو عرض دفعات مؤسسة أخرى |

## 4. نقاط وصول يجب أن تدخل في جرد الاستعلامات قبل أي migration

1. تسجيل الدخول والجلسات وقراءة الصلاحيات.
2. التحقق العام من الموظف باستخدام بصمة الرقم الوطني والاسم.
3. طلب إصدار الباج والتحقق من token.
4. جميع مسارات `/api/hr/employees` وعمليات التعديل والاستيراد.
5. إدارة الهيكل التنظيمي والنطاقات.
6. طلبات الباج والمراجعة والطباعة والاستبدال.
7. تحميل الصور والتصاميم والشعار من KV؛ يجب ألا تكفي معرفة object key للوصول.
8. التحقق العام من حالة الباج؛ يجب أن يعيد الحد الأدنى من المعلومات ولا يسمح بتعداد معرفات مؤسسات أخرى.
9. الإشعارات والاشتراكات وسجلاتها.
10. الإعدادات وسجل التدقيق والتقارير.

لم يكتمل بعد استخراج كل SQL والـ route والـ KV key من `src/index.js`؛ لذلك هذه قائمة تغطية إلزامية وليست ادعاءً بأن كل مسار فُحص.

## 5. تصميم التنفيذ الآمن المقترح

### 5.1 نموذج الملكية

- إنشاء سجل tenants مستقل مع حالة lifecycle ومرجع اعتماد المؤسسة.
- إضافة tenant_id إلى الجداول المؤسسية، مع مفاتيح مركبة وقيود FK تمنع الربط بين tenants.
- فصل هوية الموظف عن حساب الدخول، والسماح بربط حساب واحد بعضويات مصرح بها صراحة.
- جعل employee_number فريداً داخل tenant، لا على مستوى المنصة.
- عدم استخدام الرقم الوطني الخام كمعرف تبادل؛ تبقى البصمة محمية ومحدودة النطاق ولا تُكشف في APIs.

### 5.2 التفويض

- كل request يحمل tenant context موثوقاً مستخرجاً من عضوية الحساب في الخادم، لا من قيمة يرسلها العميل وحدها.
- كل query لبيانات المؤسسة يفرض tenant_id بالإضافة إلى org subtree.
- مسؤول HR يدار ضمن مؤسسة واحدة أو أكثر بتكليف صريح، ويمنع من منح صلاحيات لنفسه.
- إضافة مسؤول HR بديل يتطلب موافقة مسؤول المؤسسة وسجل تدقيق.
- عدم منح مسؤول HR صلاحية إدارة الباج أو التصميم أو الحسابات تلقائياً.

### 5.3 تبادل البيانات

- API وسيطة allowlisted، دون اتصال مباشر بين قواعد بيانات المؤسسات.
- كل طلب يحمل purpose وrequest id وidempotency key والجهة الطالبة والجهة المالكة.
- موافقة المؤسسة المالكة على حقولها، وموافقة الجهتين على النقل الوظيفي.
- عدم مشاركة صور الموظفين أو الهواتف أو الرقم الوطني الخام أو OCR افتراضياً.
- سجلات تدقيق لا تحتوي أسراراً أو بيانات تعريفية غير لازمة.

## 6. خطة تنفيذ مرحلية وبوابات توقف

| المرحلة | العمل | شرط الانتقال |
|---|---|---|
| A | إكمال inventory لكل route وSQL وKV key | تغطية 100% من مسارات البيانات |
| B | تصميم migration additive مع backfill صريح لمؤسسة Pilot الحالية | فحوص عدم وجود سجلات orphan أو تعارض |
| C | تحديث middleware وrepository/query layer لفرض tenant | لا يوجد مسار بيانات بلا tenant context |
| D | عزل الصور والتصاميم وQR والإعدادات والتدقيق | اختبارات وصول مباشر وعبر API |
| E | HR delegation لكل مؤسسة | منع self-escalation واختبارات حدود النطاق |
| F | APIs التبادل والنقل | idempotency وموافقات واختبارات replay |
| G | Preview synthetic-data security suite | نجاح جميع اختبارات cross-tenant قبل أي بيانات حقيقية |

## 7. مصفوفة الاختبارات الأمنية المطلوبة

- HR في Tenant A لا يستطيع قراءة أو تعديل موظف Tenant B حتى عند معرفة UUID.
- HR في Tenant A لا يستطيع الوصول إلى صورة أو تصميم أو ملف استيراد تابع لـ Tenant B بمعرفة المفتاح.
- لا يمكن إنشاء org child تحت parent من tenant آخر.
- لا يمكن إنشاء badge request لموظف من tenant آخر.
- لا يمكن لمدير HR تغيير tenant context بإرسال tenant_id مختلف في body أو query أو header.
- لا يمكن لمسؤول HR توسيع نطاقه أو منح نفسه صلاحية.
- البحث العام والتحقق من الباج لا يكشفان بيانات شخصية أو وجود سجلات غير مصرح بها.
- نقل الموظف لا يطبق قبل اكتمال الموافقات المطلوبة.
- إعادة إرسال طلب تبادل لا تنشئ أثراً مزدوجاً.
- إبطال عضوية المستخدم أو صلاحية HR ينعكس فوراً على الطلبات التالية.
- تعطل خدمة التبادل لا يسبب تحديثاً جزئياً لسجل الموظف.

## 8. قرار الترحيل

لا تنفذ migration tenant على قاعدة Staging القديمة ذات migration ledger غير المتطابق قبل reconciliation. لا تلمس Production D1 أو KV. اختبارات التنفيذ الأولية تكون على قاعدة Preview نظيفة وببيانات اصطناعية فقط.

**الخلاصة:** يمكن البناء على صلاحيات HR الحالية، لكن لا يجوز اعتبارها عزل مؤسسات. الخطوة التالية بعد هذا الجرد هي إكمال route/SQL/storage inventory ثم بناء migration وخطة backfill متوافقة، مع اختبارات رفض cross-tenant قبل تفعيل أي مؤسسة إضافية.


## 9. جرد مسارات الخادم ومواردها

تم استخراج المسارات التالية من `src/index.js` على `main` (1740 سطراً وقت الجرد). هذا الجرد يحدد سطح الهجوم والموارد؛ ولا يعني أن كل المسارات خضعت بعد لاختبار cross-tenant فعلي.

| المسار | الوظيفة | الجداول/الموارد الأساسية |
|---|---|---|
| `GET /api/health` | صحة الخدمة | readiness metadata |
| `GET /api/public/push-config` | إعدادات push العامة | إعدادات runtime |
| `GET /api/setup/status` | حالة التهيئة | users |
| `POST /api/setup/bootstrap` | إنشاء المسؤول الأول | users, audit_logs |
| `POST /api/auth/login` | تسجيل الدخول | users, sessions, audit_logs, login_attempts |
| `POST /api/auth/logout` | إنهاء الجلسة | sessions |
| `GET /api/auth/me` | هوية الحساب | sessions, users |
| `GET /api/auth/permissions` | الصلاحيات | user_permissions |
| `GET /api/public/badge-status` | تحقق عام من الباج | badge_requests |
| `POST /api/employee/verify` | تحقق الموظف بالهوية | employees, verification_tokens, login_attempts |
| `POST /api/employee/push/register` | تسجيل جهاز للإشعارات | verification_tokens, employees, badge_push_subscriptions |
| `POST /api/employee/push/unregister` | إلغاء جهاز | badge_push_subscriptions |
| `POST /api/employee/request` | طلب إصدار باج وصورة | badge_designs, settings, verification_tokens, badge_requests, employees, KV |
| `POST /api/hr/employees` | إضافة موظف | employees, employee_unit_history, audit_logs |
| `GET /api/admin/permissions/catalog` | كتالوج الصلاحيات | ثابت في التطبيق |
| `GET /api/admin/users` | حسابات المستخدمين | users, user_permissions |
| `/api/admin/users/:id/permissions` | استبدال منح الصلاحيات | users, user_permissions, audit_logs |
| `/api/admin/users/:id/scopes` | إدارة نطاق HR | users, user_permissions, org_units, user_permission_scopes, audit_logs |
| `/api/admin/users/:id` | تعديل حساب | users, audit_logs |
| `POST /api/hr/imports/preview` | معاينة استيراد | import_batches, import_batch_rows, org_units, employees, audit_logs |
| `/api/hr/imports/:id/finalize` | إنهاء تجهيز دفعة | import_batches, import_batch_rows, audit_logs |
| `GET /api/hr/imports` | قائمة الدفعات | import_batches |
| `GET /api/hr/imports/:id` | تفاصيل دفعة | import_batches, import_batch_rows |
| `POST /api/hr/imports/:id/cancel` | إلغاء دفعة | import_batches, import_batch_rows, audit_logs |
| `POST /api/hr/imports/:id/approve` | اعتماد تطبيق الدفعة | import_batches, employees, import_batch_rows, employee_unit_history, org_units, audit_logs |
| `GET /api/hr/employees/unassigned` | موظفون بلا وحدة | employees, org_units |
| `POST /api/hr/employees/:id/move` | نقل تنظيمي | employees, org_units, employee_unit_history, audit_logs |
| `GET /api/hr/employees/:id/history` | تاريخ الوحدة | employees, user_permission_scopes, org_units, employee_unit_history, users |
| `POST /api/hr/employees/bulk` | إدخال جماعي | مسار legacy/compatibility؛ يجب تأكيد سلوكه في مراجعة التنفيذ |
| `GET /api/hr/employees` | قائمة الموظفين | user_permission_scopes, org_units, employees |
| `POST /api/admin/users` | إنشاء مسؤول HR | users, audit_logs, user_permissions |
| `PATCH /api/hr/employees/:id` | تعديل موظف | employees, audit_logs |
| `POST /api/hr/employees/:id/status` | تفعيل/تعطيل موظف | employees, badge_push_subscriptions, audit_logs |
| `POST /api/admin/users/:id/disable` | تعطيل HR | users, sessions, audit_logs |
| `POST /api/admin/users/:id/enable` | إعادة تفعيل HR | users, audit_logs |
| `GET /api/admin/requests` | قائمة طلبات الباج | badge_requests, employees, org_units |
| `POST /api/admin/requests/:id/condition` | حالة الباج | badge_requests, audit_logs |
| `POST /api/admin/requests/:id/replace` | طلب استبدال | badge_requests, employees, audit_logs |
| `POST /api/admin/requests/:id/review` | اعتماد/رفض | badge_requests, employees, audit_logs |
| `GET /api/admin/requests/:id/photo` | صورة الطلب | badge_requests, KV |
| `POST /api/admin/requests/:id/printed` | تأكيد الطباعة | badge_requests, audit_logs |
| `GET /api/admin/requests/:id/card` | بيانات بطاقة الطباعة | badge_requests, employees, org_units, badge_designs, settings, KV |
| `GET /api/admin/designs/:id/:side` | ملف تصميم | badge_designs, KV |
| `GET /api/admin/stats` | إحصاءات | employees, badge_requests, org_units, users |
| `GET /api/admin/audit` | سجل التدقيق | audit_logs, users |
| `GET /api/admin/settings` | إعدادات المؤسسة | settings |
| `GET /api/org-units` | شجرة المؤسسة | user_permission_scopes, org_units |
| `POST /api/admin/org-units` | إضافة وحدة | org_units, audit_logs |
| `POST /api/admin/org-units/bulk` | إضافة وحدات جماعياً | org_units, audit_logs |
| `PATCH /api/admin/org-units/:id` | تعديل وحدة | org_units, audit_logs |
| `POST /api/admin/org-units/:id/deactivate` | تعطيل وحدة | org_units, employees, audit_logs |
| `GET /api/public/logo` | شعار عام | settings, KV |
| `POST /api/admin/logo` | رفع شعار | settings, audit_logs, KV |
| `POST /api/admin/designs` | رفع تصميم | badge_designs, audit_logs, KV |
| `GET /api/admin/designs` | قائمة التصاميم | badge_designs |
| `POST /api/admin/designs/:id/approve` | اعتماد تصميم | badge_designs, audit_logs |

**ملاحظة عدّ:** بعض المسارات أعلاه عُرضت بصيغة route family لتشمل أكثر من method، لذلك عدد صفوف الجدول ليس عدداً مستقلاً لطلبات HTTP. المسارات المستخرجة تشمل endpoints الثابتة والأنماط الديناميكية.

## 10. حدود التخزين الخاص (KV)

مفاتيح التخزين المستنتجة من الشيفرة الحالية:

- صور الموظفين: `portraits/{employee_id}/{uuid}`.
- ملفات التصاميم: `designs/{uuid}/front` و`designs/{uuid}/back` (تحقق من الصياغة الفعلية عند تغيير التخزين).
- الشعار: مفتاح محفوظ في `settings.official_logo_key`.

**المخاطر:** مفاتيح KV ليست tenant-scoped حالياً. حماية مسار الصورة تعتمد على التحقق من قاعدة البيانات قبل استرجاع المفتاح؛ لذلك يجب أن يتحقق المسار من tenant ownership للطلب والموظف والتصميم، لا من معرف UUID وحده. الشعار العام قد يكون public cache، ويجب تحديد ما إذا كان شعاراً عاماً للمنصة أو شعار tenant منفصل قبل التوسع.

## 11. جداول البيانات التشغيلية المكتشفة

الجداول الفعلية ذات الصلة التي ظهرت في SQL:

`users`, `sessions`, `login_attempts`, `user_permissions`, `user_permission_scopes`, `org_units`, `employees`, `employee_unit_history`, `badge_designs`, `badge_requests`, `settings`, `audit_logs`, `verification_tokens`, `badge_push_subscriptions`, `badge_push_logs`, `import_batches`, `import_batch_rows`.

لا يلزم أن تحمل كل هذه الجداول tenant_id بالطريقة نفسها: جداول المعدلات العامة قد تبقى platform-wide، بينما جداول ملكية المؤسسة يجب أن تحمل tenant context أو ترتبط بمالك مؤسسي لا يمكن تجاوزه. يحدد ذلك في تصميم migration النهائي.

## 12. فجوات يجب حسمها قبل كتابة migration

1. هل الحساب الواحد يمكن أن ينتمي إلى أكثر من مؤسسة؟ الافتراضي الآمن: لا، إلا بعضوية صريحة مستقلة لكل مؤسسة.
2. هل رقم الموظف فريد داخل المؤسسة أم داخل الجهة المصدرة الأعلى؟ يلزم اعتماد سياسة موحدة.
3. هل التحقق من الهوية الوطنية مركزي أم داخل tenant؟ يجب ألا يكشف نتيجة تطابق عابرة للمؤسسات؛ يلزم فصل معرف الشخص عن سجلات الخدمة.
4. هل الشعار والتصميم خاصان بكل مؤسسة أم يوجد تصميم أعلى معتمد؟ يجب تعريف inheritance وoverride.
5. هل مسؤول النظام الحالي يتحول إلى Platform Admin أم Tenant Admin؟ يجب فصل الدورين وعدم نقل صلاحية superuser الحالية تلقائياً.
6. ما هي المؤسسة المالكة الحالية لسجلات Pilot؟ يجب تحديد tenant ID ثابت وموافق عليه قبل backfill.
7. ما هي سياسة النقل/الإعارة والتكليف المشترك؟ لا يمكن حسمها برمجياً دون قواعد عمل معتمدة.

**شرط الخروج من مرحلة الجرد:** توثيق إجابات هذه القرارات، ثم إعداد migration additive مع dry-run report يثبت عدد السجلات التي ستُسند إلى tenant التجريبي دون تعديل أي قاعدة بيانات فعلية.


## 13. نتائج مراجعة حدود التفويض على المسارات

بعد مطابقة route handlers مع دوال التفويض، ثبتت النقاط التالية:

- عمليات الموظفين الفردية (الإضافة والتعديل والحالة والنقل والتاريخ) تستخدم فحوص صلاحية ونطاق تنظيمي في مساراتها الأساسية.
- قراءة سجل الموظفين وشجرة الوحدات تعتمد على CTE للشجرة المسموح بها، لكن دون tenant predicate مستقل.
- مسارات الاستيراد الحالية ترفض الأدوار غير `system_admin` برسالة `scoped_import_workflow_not_enabled`. هذا يمنع HR العادي حالياً، لكنه ليس تنفيذ تفويض مؤسسي متعدد المستأجرين.
- مسارات إدارة الحسابات والصلاحيات محمية بصلاحية `users.manage` التي لا تمنح لحساب HR؛ يلزم فصل Platform Admin عن Tenant Admin قبل توزيع النظام.
- عمليات الباج والتصميم والإعدادات والإحصاءات والتدقيق تعتمد صلاحيات وظيفية، ولا تحتوي tenant context؛ يجب إضافة ملكية tenant لكل سجل قبل إعادة استخدام هذه الصلاحيات في منصة مشتركة.
- endpoints العامة للتحقق من الموظف وحالة الباج لا تملك سياق مستخدم، ولذلك تحتاج سياسة بحث/تحقق لا تسمح بتعداد سجلات أو كشف وجود تطابق خارج الجهة المالكة.
- `/api/public/logo` يقرأ إعداد شعار عالمي واحد ويخزنه في KV؛ هذا لا يدعم شعارات متعددة المؤسسات.

### تصحيح طرق HTTP

- `PUT /api/hr/employees/:id` لتعديل الموظف.
- `PUT /api/admin/org-units/:id` لتعديل الوحدة التنظيمية.
- `POST` لمسارات الحالة والنقل والمراجعة والطباعة والاستبدال وفق handlers الحالية.

### متطلبات إعادة تصميم الأدوار

لا يجوز إعادة تسمية `system_admin` إلى `tenant_admin` أو إعطاء كل مؤسسة حساباً من الدور نفسه قبل إزالة قيد المسؤول الوحيد عالمياً من المخطط ووضع نموذج واضح:

- `platform_admin`: إدارة المنصة والحوكمة العامة، مع وصول استثنائي مراقب.
- `tenant_admin`: إدارة المؤسسة المفوضة فقط.
- `hr_manager`: إدارة سجل موظفي المؤسسة ضمن نطاق تنظيمي.
- `badge_operator` وأدوار أخرى: تمنح صلاحيات الباج وفق تفويض المؤسسة، ولا تتجاوز tenant boundary.

يجب أن تكون عضوية المستخدم ونطاق صلاحياته tenant-bound، وأن تُرفض الطلبات إذا تعارض tenant الموجود في الجلسة مع tenant المورد حتى لو كان UUID صحيحاً.


## 14. مطابقة قاعدة Preview الفعلية (قراءة فقط)

**قاعدة الفحص:** `babylon-health-id-preview-v1`  
**D1 ID:** `6cbec402-c018-4c2a-992c-e16942cf7a94`  
**نوع الفحص:** SELECT وPRAGMA فقط؛ لم تُنفذ أي كتابة أو migration.

نتائج الفحص:
- سجل `d1_migrations` يحتوي تسلسلاً من `0001` إلى `0020`.
- فرع `main` وقت الفحص يحتوي ملفات migrations حتى `0013` فقط.
- عُثر على ملفات migrations `0014` إلى `0020` في الفرع `feature/identity-quality-nfc-print-sizes-2027`، وهي تطابق أسماء سجل Preview:
  - `0014_baghdad_badge_expiry_triggers.sql`
  - `0015_push_token_key_version.sql`
  - `0016_admin_totp_mfa.sql`
  - `0017_dynamic_rbac_registry_review.sql`
  - `0018_employee_identity_change_requests.sql`
  - `0019_employee_notifications.sql`
  - `0020_identity_capture_and_photo_review.sql`
- هذا الفرع متقدم على main بـ 218 commit ومتأخر عنه بـ 4 commits وقت المقارنة. لا نستنتج من ذلك وحده أنه مصدر النشر الحالي؛ يلزم فحص deployment metadata قبل نسب Worker إلى commit معين.
- مخطط Preview يتضمن جداول إضافية لم تكن ضمن جرد main السابق: `auth_mfa_challenges`, `user_mfa_recovery_codes`, `roles`, `role_permissions`, `user_role_assignments`, `employee_identity_change_requests`, `employee_notifications`, `employee_registry_reviews`.

### أثر الانحراف

1. أي migration جديدة مبنية على main فقط قد تصطدم بجداول أو أعمدة موجودة في Preview.
2. لا يجوز إعادة تطبيق migrations 0014–0020 على Preview.
3. يجب اختيار commit baseline واحد معتمد يجمع Worker source وmigrations التي تطابق قاعدة Preview قبل تنفيذ Multi-Tenant.
4. يجب توسيع tenant inventory ليشمل الجداول الإضافية:
   - MFA challenges وrecovery codes ترتبط بحسابات المستخدمين، ويجب أن تتبع حساباً/عضوية tenant وفق سياسة الحساب.
   - roles وrole_permissions وuser_role_assignments تحتاج فصلاً بين كتالوج أدوار المنصة وأدوار المؤسسة، مع tenant-bound assignments.
   - employee_identity_change_requests وemployee_notifications وemployee_registry_reviews يجب أن ترث tenant ownership من الموظف، وتفرض ذلك على كل قراءة وكتابة.
5. Migration ledger وحده لا يثبت أن الشيفرة المنشورة تطابق المخطط؛ يجب التحقق من commit/deployment metadata واختبار readiness contract.

**بوابة توقف جديدة:** لا يبدأ بناء أو تطبيق migration `0021` قبل تثبيت baseline موحد ومراجعة كل التغييرات بين main وفرع migrations 0014–0020. لا يتم تعديل قاعدة Preview أو Production أثناء هذه المطابقة.


## 15. تحقق من نشر Worker Preview

تمت قراءة بيانات النشر من Cloudflare API فقط، دون إجراء أي تعديل:
- Worker: `babylon-health-id-preview`.
- آخر deployment ظاهر: `218a3a93-6775-4959-b449-7fecddc69d9d`.
- Version النشط: `9315b3b7-20b2-4d3a-bc35-609b7a2fb462` بنسبة 100%.
- Binding قاعدة البيانات يشير إلى D1 Preview نفسها: `6cbec402-c018-4c2a-992c-e16942cf7a94`.
- Binding KV يشير إلى Preview namespace: `0abe74f1ebeb48cc8dc5b6734891a381`.

بيانات النسخة لا تكشف Git commit SHA؛ لذلك لا يمكن نسبة النشر إلى branch أو commit محدد اعتماداً على هذه الاستجابة. تأكد فقط أن Worker المنشور مربوط بموارد Preview المنفصلة كما هو متوقع.

**القرار:** لا ننفذ tenant migration ولا ننشر Worker جديداً حتى يتم تثبيت مصدر الشيفرة الفعلي للنسخة النشطة، ومطابقة الشيفرة مع migrations 0014–0020 وسجل D1. 


## 16. بيانات Preview ونتائج PR #94

### حالة البيانات في Preview

قراءات COUNT فقط على قاعدة Preview أثبتت أن الجداول التالية فارغة وقت الفحص:
- users
- employees
- org_units
- badge_requests
- import_batches
- badge_designs
- user_permission_scopes

لم تُقرأ أسماء أو أرقام أو صور أي موظف. هذه النتيجة تعني أن Preview الحالية لا تحتاج backfill لسجلات موظفين، لكنها لا تثبت شيئاً عن Production ولا تسمح بافتراض أن Production فارغة.

### مصدر migrations المتقدمة

- PR #94 مفتوح كـ Draft وغير مدمج.
- Head: `feature/identity-quality-nfc-print-sizes-2027`، SHA `6dde64c93d6ba37e36a234295b5273a5ce66e5b5`.
- Base: `release/rc-candidate-2026-12-31`.
- يتضمن migrations 0015–0020 فوق migration 0014 الموجودة في base.
- Worker Validation على head أعلاه: PASS، run `52975360079`.
- Security analysis: PASS، run `52975360034`.
- RC Preview workflow: FAIL في خطوة التحقق من السر `CLOUDFLARE_API_TOKEN`؛ خطوات apply migration وdeploy وruntime smoke test تم تخطيها. لم تُحاول هذه الوظيفة النشر ولم تلمس Production.
- فشل deploy-preview سببه غياب secret في GitHub Actions، وليس فشل الاختبارات أو فشل Wrangler dry-run.

**قرار baseline المقترح:** يجب أن تكون تغييرات Multi-Tenant مبنية على PR #94 head/فرعه أو على commit موحد لاحق يجمعه مع main، لا على main وحده. لا يتم دمج PR #94 أو إعادة توجيه قواعده ضمن هذا الجرد؛ يظل PR منفصلاً للمراجعة.
