# Babylon Health ID

منصة تجريبية لإدارة طلبات الباجات التعريفية لموظفي قطاع الهاشمية – دائرة صحة بابل.

> تنبيه: هذا المستودع في مرحلة التطوير. لا تستخدمه لإدخال بيانات موظفين حقيقية أو صور بطاقات وطنية قبل استكمال مراجعة الأمن والخصوصية والاختبارات والنشر المؤسسي.

## Hosting architecture
- GitHub Pages: static public information/demo interface only.
- Flask backend: requires a separate Python-capable host and persistent database.
- GitHub Pages cannot run Flask, Python server routes, SQLite, OCR server-side, or authenticated admin workflows.

## Development
See `README.md` in the development branch for setup and deployment notes.
