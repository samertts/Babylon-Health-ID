"""Regression tests for Cloudflare production/staging resource isolation."""
from pathlib import Path
import tomllib
import unittest


class CloudflareEnvironmentIsolationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config = tomllib.loads(
            Path("wrangler.toml").read_text(encoding="utf-8")
        )

    def test_preview_uses_a_distinct_d1_database(self):
        production = self.config["d1_databases"]
        preview = self.config["env"]["preview"]["d1_databases"]

        self.assertEqual(len(production), 1)
        self.assertEqual(len(preview), 1)
        self.assertEqual(production[0]["binding"], "DB")
        self.assertEqual(preview[0]["binding"], "DB")
        self.assertEqual(production[0]["database_name"], "babylon-health-id-db")
        self.assertEqual(preview[0]["database_name"], "babylon-health-id-phase4-test")
        self.assertEqual(preview[0]["database_id"], "3e362eb2-c21f-409d-9e01-e269bc40db8f")
        self.assertNotEqual(
            production[0]["database_id"], preview[0]["database_id"],
            "Preview must never point to the production D1 database.",
        )

    def test_preview_uses_a_distinct_private_kv_namespace(self):
        production = self.config["kv_namespaces"]
        preview = self.config["env"]["preview"]["kv_namespaces"]

        self.assertEqual(len(production), 1)
        self.assertEqual(len(preview), 1)
        self.assertEqual(production[0]["binding"], "BABYLON_HEALTH_FILES")
        self.assertEqual(preview[0]["binding"], "BABYLON_HEALTH_FILES")
        self.assertNotEqual(
            production[0]["id"], preview[0]["id"],
            "Preview must never share the production KV namespace.",
        )

    def test_preview_worker_has_a_distinct_name(self):
        self.assertNotEqual(
            self.config["name"], self.config["env"]["preview"]["name"]
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
