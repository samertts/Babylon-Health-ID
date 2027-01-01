from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]


class PortraitQualityContractTests(unittest.TestCase):
    def test_portrait_quality_is_checked_locally_before_upload(self):
        app = (ROOT / "public/app.js").read_text(encoding="utf-8")
        self.assertIn("async function evaluatePortraitQuality", app)
        self.assertIn("blurVariance<8", app)
        self.assertIn('mean<38', app)
        self.assertIn('mean>224', app)
        self.assertIn('new FaceDetector', app)
        self.assertIn('window.portraitQuality=await evaluatePortraitQuality', app)
        self.assertIn('if(!window.portraitQuality)', app)
        self.assertIn('requiresManualConfirmation&&!$("#portraitFaceConfirm").checked', app)


if __name__ == "__main__":
    unittest.main()
