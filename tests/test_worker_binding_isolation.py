import tomllib
import unittest
from pathlib import Path


class WorkerBindingIsolationTests(unittest.TestCase):
    def test_production_and_preview_resources_are_isolated(self):
        config = tomllib.loads(Path("wrangler.toml").read_text(encoding="utf-8"))
        production_d1 = config["d1_databases"][0]
        preview_d1 = config["env"]["preview"]["d1_databases"][0]
        preview_alias_d1 = config["previews"]["d1_databases"][0]
        production_kv = config["kv_namespaces"][0]
        preview_kv = config["env"]["preview"]["kv_namespaces"][0]
        preview_alias_kv = config["previews"]["kv_namespaces"][0]

        self.assertEqual(production_d1["database_name"], "babylon-health-id-db")
        self.assertEqual(production_d1["database_id"], "ffe7861a-2293-4d7b-92e6-f234e5f69617")
        self.assertEqual(preview_d1["database_name"], "babylon-health-id-preview-v1")
        self.assertEqual(preview_d1["database_id"], "6cbec402-c018-4c2a-992c-e16942cf7a94")
        self.assertNotEqual(production_d1["database_id"], preview_d1["database_id"])
        self.assertNotEqual(production_kv["id"], preview_kv["id"])
        self.assertEqual(preview_d1["database_id"], preview_alias_d1["database_id"])
        self.assertEqual(preview_kv["id"], preview_alias_kv["id"])

    def test_preview_build_never_uses_experimental_wranger_preview_command(self):
        workflow = Path(".github/workflows/worker-validation.yml").read_text(encoding="utf-8")
        self.assertIn("wrangler@4.177.0 deploy --dry-run --env preview", workflow)
        self.assertNotIn("wrangler preview", workflow)

    def test_rc_workflow_separates_worker_and_d1_tokens(self):
        workflow = Path(".github/workflows/rc-preview-gated.yml").read_text(encoding="utf-8")
        self.assertIn("secrets.CLOUDFLARE_API_TOKEN", workflow)
        self.assertIn("secrets.CLOUDFLARE_D1_API_TOKEN", workflow)
        self.assertIn("Account D1 Edit permission", workflow)
        self.assertIn("Workers Editor permission", workflow)
        self.assertIn("CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_D1_API_TOKEN }}", workflow)

    def test_preview_deploy_script_uses_named_environment(self):
        script = Path("scripts/cloudflare-preview-deploy.sh").read_text(encoding="utf-8")
        self.assertIn("wrangler@4.177.0 deploy --env preview", script)
        self.assertNotIn("wrangler preview", script)


if __name__ == "__main__":
    unittest.main()
