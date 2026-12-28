from pathlib import Path
import unittest


class CloudflareKVStorageContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = Path("src/index.js").read_text(encoding="utf-8")

    def test_uses_existing_kv_binding(self):
        self.assertIn("env.BABYLON_HEALTH_FILES", self.source)
        self.assertIn("getWithMetadata(key,{type:\"arrayBuffer\"})", self.source)

    def test_uploads_binary_and_content_type_metadata(self):
        self.assertIn("await file.arrayBuffer()", self.source)
        self.assertIn("metadata:{contentType:file.type}", self.source)

    def test_no_r2_specific_api_remains(self):
        self.assertNotIn("env.PRIVATE_FILES", self.source)
        self.assertNotIn("writeHttpMetadata", self.source)
        self.assertNotIn("httpMetadata", self.source)

    def test_private_images_are_not_publicly_cached(self):
        self.assertIn('publicCache?"public, max-age=300":"private, no-store"', self.source)
        self.assertIn('headers.set("Content-Disposition","inline; filename=portrait")', self.source)


if __name__ == "__main__":
    unittest.main(verbosity=2)
