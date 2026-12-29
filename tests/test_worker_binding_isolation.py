import tomllib
import unittest
from pathlib import Path


class WorkerBindingIsolationTests(unittest.TestCase):
    def test_production_and_preview_use_distinct_databases_and_file_stores(self):
        config = tomllib.loads(Path("wrangler.toml").read_text(encoding="utf-8"))
        production_d1 = config["d1_databases"][0]
        preview_d1 = config["env"]["preview"]["d1_databases"][0]
        production_kv = config["kv_namespaces"][0]
        preview_kv = config["env"]["preview"]["kv_namespaces"][0]

        self.assertEqual(production_d1["database_name"], "babylon-health-id-db")
        self.assertEqual(preview_d1["database_name"], "babylon-health-id-staging")
        self.assertNotEqual(production_d1["database_id"], preview_d1["database_id"])
        self.assertNotEqual(production_kv["id"], preview_kv["id"])


if __name__ == "__main__":
    unittest.main()
