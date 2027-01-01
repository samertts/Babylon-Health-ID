from pathlib import Path
import json
import unittest


class PwaPrivacyContractTests(unittest.TestCase):
    def test_manifest_is_valid_and_installable(self):
        manifest = json.loads(
            Path("public/manifest.webmanifest").read_text(encoding="utf-8")
        )
        self.assertEqual(manifest["start_url"], "/")
        self.assertEqual(manifest["scope"], "/")
        self.assertEqual(manifest["display"], "standalone")
        self.assertIn("ar", manifest["lang"])

    def test_service_worker_never_caches_api_requests(self):
        worker = Path("public/sw.js").read_text(encoding="utf-8")
        self.assertIn('url.pathname.startsWith("/api/")', worker)
        self.assertIn("request.method !== \"GET\"", worker)
        self.assertIn('caches.match("/offline.html")', worker)
        self.assertIn("}).catch(() => cached || Response.error());", worker)
        self.assertIn('"/offline.html"', worker)

    def test_offline_fallback_warns_against_local_personal_data_storage(self):
        offline = Path("public/offline.html").read_text(encoding="utf-8")
        self.assertIn("لا تُحفظ الأرقام الوطنية أو الصور أو الطلبات محلياً", offline)
        self.assertIn("يلزم الاتصال بالإنترنت", offline)
        self.assertIn("قطاع الهاشمية للرعاية الصحية الأولية", offline)
        app = Path("public/app.js").read_text(encoding="utf-8")
        html = Path("public/index.html").read_text(encoding="utf-8")
        self.assertIn('requestMethod!=="GET"&&navigator.onLine===false', app)
        self.assertIn('offline_writes_disabled', app)
        self.assertIn('id="offlineNotice"', html)
        self.assertIn('updateConnectivityNotice', app)

    def test_portrait_preview_uses_canvas_not_raw_blob_urls(self):
        app = Path("public/app.js").read_text(encoding="utf-8")
        html = Path("public/index.html").read_text(encoding="utf-8")
        self.assertIn("async function drawPortraitPreview(source)", app)
        self.assertIn("ctx.drawImage(image", app)
        self.assertNotIn("URL.createObjectURL(f)", app)
        self.assertNotIn("URL.createObjectURL(b)", app)
        self.assertIn('<canvas id="portraitPreview"', html)
        self.assertIn('accept="image/jpeg,image/png,image/webp"', html)

    def test_public_identity_is_limited_to_hashemiyah_sector(self):
        for path in (
            "public/index.html", "public/app.js", "public/sw.js",
            "public/push.js", "public/offline.html", "public/manifest.webmanifest",
            "src/index.js",
        ):
            content = Path(path).read_text(encoding="utf-8")
            self.assertNotIn("وزارة الصحة", content, path)
            self.assertNotIn("دائرة صحة بابل", content, path)
            self.assertNotIn("منصة الهويات الوظيفية", content, path)
        self.assertIn(
            "قطاع الهاشمية للرعاية الصحية الأولية",
            Path("public/index.html").read_text(encoding="utf-8"),
        )

    def test_api_ids_are_escaped_before_html_insertion(self):
        app = Path("public/app.js").read_text(encoding="utf-8")
        for attribute in (
            "data-preview-front", "data-preview-back", "data-design",
            "data-photo", "data-approve", "data-reject", "data-card",
            "data-condition", "data-replace",
        ):
            self.assertIn(attribute + '=\'"+esc(x.id)+"\'', app)
        self.assertIn("encodeURIComponent(b.dataset.previewFront)", app)
        self.assertIn("encodeURIComponent(b.dataset.photo)", app)
        self.assertIn("encodeURIComponent(id)", app)

    def test_app_registers_service_worker_only_over_secure_origins(self):
        app = Path("public/app.js").read_text(encoding="utf-8")
        self.assertIn('navigator.serviceWorker.register("/sw.js"', app)
        self.assertIn('location.protocol === "https:"', app)
        self.assertIn('location.hostname === "localhost"', app)
        self.assertIn("function registerPwaServiceWorker()", app)
        self.assertIn("registerPwaServiceWorker();", app)


if __name__ == "__main__":
    unittest.main(verbosity=2)
