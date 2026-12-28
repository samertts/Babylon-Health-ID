# Babylon Health ID

منصة تطويرية لإدارة طلبات الباجات التعريفية لموظفي قطاع الهاشمية – دائرة صحة بابل.

## حالة المشروع
- فرع التطوير الحالي: `develop/camera-and-pages`.
- الواجهة التعريفية الثابتة معدّة لـ GitHub Pages.
- أضيفت واجهات تصوير مباشر للبطاقة الوطنية بالكاميرا، وتصوير الصورة الشخصية بالكاميرا أو اختيارها من الاستوديو.
- التطبيق الخلفي يعتمد Flask وOCR محلياً عبر Tesseract، ويحتاج إلى تشغيل منفصل على خادم يدعم Python.
- لم يُفعّل GitHub Pages على إعدادات المستودع ولم يثبت نجاح نشره بعد.
- هذه النسخة ليست جاهزة للإنتاج أو لإدخال بيانات الموظفين الحقيقية.

## Hosting
GitHub Pages serves only static HTML/CSS/JavaScript. It does not run Flask, Python, OCR, SQLite, sessions, or private admin workflows. The backend must be deployed separately with persistent private storage, HTTPS, PostgreSQL for production, encrypted backups, rate limiting, and approved data residency.

## Privacy
Do not commit employee rosters, national ID images/numbers, portraits, database files, secrets, or production uploads to this public repository. OCR plus roster matching is not proof of card authenticity or proof that the person holding the phone is the employee. Administrative review remains mandatory.

## Next steps before production
1. Commit and test the complete Flask application package from the release archive.
2. Enable GitHub Pages in Settings → Pages → Build and deployment → GitHub Actions.
3. Verify the Pages workflow completes successfully.
4. Deploy the Flask backend to an approved private host with persistent storage and TLS.
5. Run end-to-end tests on Android and iOS; validate OCR on authorized Iraqi ID samples.
6. Complete security, privacy, operational, and data-residency review.
