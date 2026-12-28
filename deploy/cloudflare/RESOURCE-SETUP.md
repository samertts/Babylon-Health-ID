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

## 3. تطبيق مخطط D1

افتح D1 → `babylon-health-id-db` → Console، ونفّذ محتوى الملف `migrations/0001_initial.sql` مرة واحدة فقط على قاعدة فارغة. إذا سبق تطبيقه، لا تعِد تنفيذه قبل فحص الجداول؛ أوامر CREATE TABLE ليست كلها قابلة لإعادة التشغيل.

تحقق من وجود الجداول:
`users`, `employees`, `org_units`, `badge_designs`, `badge_requests`, `sessions`, `audit_logs`, `verification_tokens`, `login_attempts`, `settings`.

## 4. الأسرار

من Worker → Settings → Variables and Secrets، أضف كـEncrypted Secrets:
- `BOOTSTRAP_SECRET`: قيمة عشوائية قوية لا تقل عن 32 بايت.
- `NATIONAL_ID_PEPPER`: قيمة عشوائية مختلفة لا تقل عن 32 بايت.

أنشئ القيم محلياً على جهازك. لا ترسلها في المحادثة ولا تضعها في GitHub. لا تستخدم كلمة مرورك الشخصية.

## 5. إنشاء مسؤول النظام الأول

بعد ربط D1 وKV وتطبيق الترحيل وإضافة الأسرار، نفّذ الطلب من جهازك الموثوق محلياً مع استبدال القيم الوهمية. لا تشارك الأمر بعد إدخال السر الحقيقي:

```bash
curl -X POST "https://babylon-health-id.fetphash.workers.dev/api/setup/bootstrap" \
  -H "Content-Type: application/json" \
  -H "X-Bootstrap-Secret: YOUR_BOOTSTRAP_SECRET" \
  --data '{"username":"your-admin-user","display_name":"System Administrator","password":"UNIQUE_PASSWORD_AT_LEAST_14_CHARS"}'
```

يعمل Bootstrap فقط عندما يكون جدول users فارغاً. لا يمكنه إنشاء مسؤول أول ثانٍ.

## 6. التحقق بعد النشر

- افتح `/api/health`: يجب أن تكون `database: true` و`privateStorage: true` و`storage: "Cloudflare KV"`.
- سجّل الدخول بمسؤول النظام.
- أنشئ حساب مدير الموارد البشرية.
- أضف موظفاً تجريبياً ببيانات وهمية، ثم اختبر مطابقة الاسم والرقم الوطني.
- اختبر رفع صورة اختبار غير شخصية، معاينتها من حساب مسؤول النظام، ثم حذف بيانات الاختبار.
- اختبر اعتماد طلب وطباعة الباج التجريبي.
- لا تستخدم سجلات موظفين حقيقية قبل موافقة الدائرة.

## 7. حدود الخطة المجانية

Cloudflare Workers KV Free حالياً: 1 GB تخزين، 100,000 قراءة/يوم، 1,000 كتابة/يوم، وحجم قيمة أقصى 25 MiB. هذه الحدود تتغير؛ راجع صفحة Cloudflare الرسمية. KV ذو اتساق نهائي وقد يتأخر ظهور الملفات عبر المواقع الجغرافية. لذلك اعتبره تخزيناً تجريبياً منخفض الحجم فقط. لا توجد ضمانات SLA مؤسسية ولا تأكيد بأن البيانات مخزنة داخل العراق.

## 8. بوابات إطلاق الإنتاج

قبل اعتماد النظام رسمياً يجب إضافة/اختبار CAPTCHA، وتقوية تحديد المحاولات، وإعداد نسخ احتياطية واستعادة لـD1، وإدارة دورة حياة الملفات والحذف، واختبار أمني شامل، واختبار OCR على عينات مصرح بها، وموافقة أمن المعلومات والشؤون القانونية في دائرة صحة بابل. نجاح CI أو dry-run لا يعني أن الخدمة اجتازت اختباراً حياً.
