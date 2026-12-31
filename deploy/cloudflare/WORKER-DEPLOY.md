# نشر منظومة الباج التعريفي لقطاع الهاشمية على Cloudflare Workers

## إعداد المشروع

- ملف الإعداد: wrangler.toml.
- نقطة الدخول: src/index.js.
- ملفات الواجهة: public/.
- قاعدة البيانات: Cloudflare D1 عبر binding DB.
- التخزين الخاص: Workers KV عبر binding BABYLON_HEALTH_FILES.
- لا يوجد اعتماد حالي على R2.

## الفصل بين Preview وProduction

- موارد الجذر في wrangler.toml هي موارد Production.
- موارد env.preview وpreviews هي موارد Staging منفصلة.
- يجب أن يبقى D1 وKV الخاصان ببيئة Preview منفصلين عن Production.
- لا تضع أسرار Production في Preview أو العكس.

## أوامر التحقق

يُنفذ CI:
- فحص JavaScript.
- تشغيل كل migrations على SQLite نظيفة للتحقق من ترتيبها.
- اختبارات schema integrity وruntime contracts.
- Wrangler deploy dry-run للإنتاج.
- Wrangler deploy dry-run لبيئة Preview.

للنشر اليدوي على Preview فقط بعد نجاح CI والتحقق من bindings:

    npx wrangler deploy --env preview

لا تستخدم npx wrangler preview؛ فهو مسار تجريبي قديم وليس مسار النشر المعتمد.

## Production

لا تنفذ نشر Production من هذه الوثيقة. يتطلب ذلك موافقة صريحة منفصلة، ونجاح جميع بوابات القبول في docs/TESTING-AND-RELEASE-CHECKLIST.md، ونسخة احتياطية واستعادة مجرّبة، وموافقة الجهة المخولة في قطاع الهاشمية للرعاية الصحية الأولية.

## حدود التحقق

نجاح build أو dry-run لا يثبت:
- تطبيق migrations على قاعدة D1 الفعلية.
- وجود الأسرار والـbindings الحية.
- نجاح bootstrap أو تسجيل الدخول.
- نجاح رفع الصور أو الطباعة الفعلية.
- جاهزية النظام لمعالجة بيانات موظفين حقيقية.
