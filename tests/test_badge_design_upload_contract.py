from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]


class BadgeDesignUploadContractTests(unittest.TestCase):
    def test_server_accepts_supported_image_signatures(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        for marker in ("image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"):
            self.assertIn(marker, source)
        self.assertIn("10 * 1024 * 1024", source)
        self.assertIn("design_front_and_back_must_be_valid_image_under_10mb", source)

    def test_frontend_has_independent_dropzones_and_previews(self):
        html = (ROOT / "public" / "index.html").read_text(encoding="utf-8")
        app = (ROOT / "public" / "app.js").read_text(encoding="utf-8")
        for element_id in (
            "designFrontDrop", "designBackDrop",
            "designFrontPreview", "designBackPreview",
            "designUploadStatus",
        ):
            self.assertIn(element_id, html)
        self.assertIn("setupDesignDropzone(\"front\")", app)
        self.assertIn("setupDesignDropzone(\"back\")", app)
        self.assertIn("new FormData()", app)
        self.assertIn('data.append("front",front,front.name)', app)
        self.assertIn('data.append("back",back,back.name)', app)

    def test_legacy_five_megabyte_back_limit_is_removed(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        self.assertNotIn(
            'validImage(back,["image/jpeg","image/png","image/webp"],5*1024*1024)',
            source,
        )


if __name__ == "__main__":
    unittest.main()
