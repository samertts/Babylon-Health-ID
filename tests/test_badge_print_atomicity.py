from pathlib import Path
import unittest


class BadgePrintAtomicityContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")

    def test_print_transition_and_audit_share_one_d1_batch(self):
        start = self.worker.index('if(printedMatch&&method==="POST")')
        end = self.worker.index('const cardMatch=', start)
        route = self.worker[start:end]
        self.assertIn("env.DB.batch([", route)
        self.assertIn("UPDATE badge_requests SET status='printed'", route)
        self.assertIn('INSERT INTO audit_logs', route)
        self.assertNotIn("await audit(env,user", route)

    def test_printing_is_idempotent(self):
        start = self.worker.index('if(printedMatch&&method==="POST")')
        end = self.worker.index('const cardMatch=', start)
        route = self.worker[start:end]
        self.assertIn('already_printed:true', route)
        self.assertIn('existing.status!=="approved"', route)

    def test_only_approved_requests_can_be_printed(self):
        start = self.worker.index('if(printedMatch&&method==="POST")')
        end = self.worker.index('const cardMatch=', start)
        route = self.worker[start:end]
        self.assertIn('request_must_be_approved_before_printing', route)


if __name__ == "__main__":
    unittest.main(verbosity=2)
