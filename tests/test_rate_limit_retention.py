import pathlib
import unittest


class RateLimitRetentionTests(unittest.TestCase):
    def test_rate_limit_state_has_bounded_retention(self):
        source = pathlib.Path("src/index.js").read_text(encoding="utf-8")
        start = source.index("async function incrementRateLimit")
        end = source.index("\nasync function rateLimit(", start)
        implementation = source[start:end]
        self.assertIn('DELETE FROM login_attempts WHERE window_started<?', implementation)
        self.assertIn("now-86400", implementation)

    def test_rate_limit_window_remains_ten_minutes(self):
        source = pathlib.Path("src/index.js").read_text(encoding="utf-8")
        start = source.index("async function incrementRateLimit")
        end = source.index("\nasync function rateLimit(", start)
        implementation = source[start:end]
        self.assertIn("window=600", implementation)
        self.assertIn("attempts<=limit", implementation)


if __name__ == "__main__":
    unittest.main()
