import base64
import importlib.util
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

MODULE_SPEC = importlib.util.spec_from_file_location(
    "diagnose_cloud_shell",
    Path(__file__).with_name("diagnose-cloud-shell.py"),
)
diagnostics = importlib.util.module_from_spec(MODULE_SPEC)
MODULE_SPEC.loader.exec_module(diagnostics)


class CloudShellDiagnosticsTests(unittest.TestCase):
    def test_installer_forces_personal_data_collection_off_before_service_start(self):
        installer = Path(__file__).with_name("install.sh").read_text()
        gate_position = installer.index('STEP="privacy-gate"')
        service_position = installer.index('STEP="systemd-nginx-and-autosync"')
        gate = installer[gate_position:service_position]

        self.assertLess(gate_position, service_position)
        self.assertIn("ENABLE_PII_COLLECTION=false", gate)
        self.assertIn("mv -f \"$ENV_TMP\" \"$ENV_FILE\"", gate)
        self.assertNotIn("0.0.0.0/0", gate)

    def test_source_cidr_is_ipv4_host_only(self):
        self.assertEqual(diagnostics.valid_cloud_shell_cidr("198.51.100.23"), "198.51.100.23/32")
        self.assertIsNone(diagnostics.valid_cloud_shell_cidr("2001:db8::1"))
        self.assertIsNone(diagnostics.valid_cloud_shell_cidr("not-an-ip"))

    def test_os_login_certificate_login_is_read_from_principals(self):
        details = "Type: ED25519-CERT\nPrincipals:\n        cloud-user-42\nValid: forever\n"
        self.assertEqual(diagnostics.extract_certificate_login(details), "cloud-user-42")
        self.assertEqual(
            diagnostics.extract_certificate_login("Principals: inline-login\n"),
            "inline-login",
        )
        self.assertIsNone(diagnostics.extract_certificate_login("No principal section"))

    def test_exact_public_ssh_rule_is_narrowable(self):
        rule = {
            "direction": "INGRESS",
            "protocol_name": "TCP",
            "ports": {"from_port": 22, "to_port": 22},
            "v4_cidr_blocks": ["0.0.0.0/0"],
        }
        self.assertTrue(diagnostics.is_exact_public_ssh_rule(rule))

    def test_ssh_rules_with_extra_ports_or_sources_are_not_auto_removed(self):
        extra_port = {
            "direction": "INGRESS",
            "protocol_name": "TCP",
            "ports": {"from_port": 22, "to_port": 23},
            "v4_cidr_blocks": ["0.0.0.0/0"],
        }
        mixed_sources = {
            "direction": "INGRESS",
            "protocol_name": "TCP",
            "ports": {"from_port": 22, "to_port": 22},
            "v4_cidr_blocks": ["0.0.0.0/0", "198.51.100.0/24"],
        }
        self.assertFalse(diagnostics.is_exact_public_ssh_rule(extra_port))
        self.assertFalse(diagnostics.is_exact_public_ssh_rule(mixed_sources))

    def test_combined_half_ranges_are_detected_as_public_ssh(self):
        rules = [
            {
                "direction": "INGRESS",
                "protocol_name": "TCP",
                "ports": {"from_port": 22, "to_port": 22},
                "v4_cidr_blocks": [cidr],
            }
            for cidr in ("0.0.0.0/1", "128.0.0.0/1")
        ]
        self.assertTrue(diagnostics.group_allows_ssh_from_any_ip(rules))

    def test_scoped_rule_update_uses_only_cloud_shell_cidr(self):
        with patch.object(diagnostics, "run_yc_update") as run_update:
            diagnostics.update_restricted_ssh_rules(
                "sg-test",
                "198.51.100.23/32",
                add_rule=True,
                delete_rule_ids=["rule-public-ssh"],
            )
        args = run_update.call_args.args
        self.assertTrue(any("v4-cidrs=198.51.100.23/32" in arg for arg in args))
        self.assertIn("--delete-rule-id", args)
        self.assertIn("rule-public-ssh", args)
        self.assertNotIn("0.0.0.0/0", args)

    def test_remote_bootstrap_is_bound_to_prod_ru(self):
        command = diagnostics.remote_bootstrap_command("198.51.100.23/32")
        encoded = command.split("printf %s ", 1)[1].split(" | base64 -d", 1)[0]
        script = base64.b64decode(encoded).decode("utf-8")
        self.assertIn("BRANCH=prod-ru", script)
        self.assertIn("ALTAMO_SSH_SOURCE_CIDR", script)
        self.assertNotIn("origin/main", script)
        self.assertNotIn("0.0.0.0/0", script)
        syntax_check = subprocess.run(["bash", "-n"], input=script, text=True, capture_output=True)
        self.assertEqual(syntax_check.returncode, 0, syntax_check.stderr)

    def test_remote_bootstrap_stops_before_replacing_a_branch_without_robokassa(self):
        command = diagnostics.remote_bootstrap_command("198.51.100.23/32")
        encoded = command.split("printf %s ", 1)[1].split(" | base64 -d", 1)[0]
        script = base64.b64decode(encoded).decode("utf-8")

        self.assertEqual(script.count("REMOTE_RESULT=RUSSIAN_BRANCH_NOT_READY"), 2)
        self.assertIn('cat-file -e "origin/$BRANCH:artifacts/api-server/src/routes/robokassa.ts"', script)
        self.assertIn('cat-file -e "$BRANCH:artifacts/api-server/src/routes/robokassa.ts"', script)
        self.assertIn("exit 24", script)


if __name__ == "__main__":
    unittest.main()
