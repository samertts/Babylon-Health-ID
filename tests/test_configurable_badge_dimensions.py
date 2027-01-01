from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]


class ConfigurableBadgeDimensionsTests(unittest.TestCase):
    """Guard the physical print-size contract without requiring a printer."""
    def test_print_route_accepts_bounded_physical_dimensions(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn('url.searchParams.get("width")||"53.98"', source)
        self.assertIn('url.searchParams.get("height")||"85.60"', source)
        self.assertIn("badgeWidth<40||badgeWidth>100", source)
        self.assertIn("badgeHeight<50||badgeHeight>140", source)
        self.assertIn('invalid_badge_dimensions', source)

    def test_print_css_uses_requested_dimensions_and_scales_content(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn('.replaceAll("53.98mm",badgeWidthText+"mm")', source)
        self.assertIn('.replaceAll("85.60mm",badgeHeightText+"mm")', source)
        self.assertIn("badgeScale.toFixed(4)", source)
        self.assertIn("badgeWidthInput", source)
        self.assertIn("badgeHeightInput", source)
        self.assertIn("applyBadgeSize", source)

    def test_default_cr80_dimensions_are_preserved(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn('url.searchParams.get("width")||"53.98"', source)
        self.assertIn('url.searchParams.get("height")||"85.60"', source)


if __name__ == "__main__":
    unittest.main(verbosity=2)
