"""Offline regression tests. All rows and files here are synthetic."""
import copy
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

from package_export import scan_text
from verify_export import (TABLE_KEYS, bundle_availability, check_archives,
                           check_files, checked_path, compare_snapshots,
                           validate_snapshot)


def fixture():
    tables = {name: [] for name in TABLE_KEYS}
    tables["product_inventory"] = [
        {"product_id": "leaf", "quantity": 12, "updated_at": "2026-01-01T00:00:00+00:00"}
    ]
    tables["product_bundle_components"] = [
        {"bundle_product_id": "set", "component_product_id": "leaf", "quantity_per_bundle": 6}
    ]
    return {
        "format": "altamo-readonly-export-v1", "environment": "development",
        "tables": tables, "rowCounts": {name: len(rows) for name, rows in tables.items()},
        "discoveredTables": [{"schema": "public", "table": name} for name in TABLE_KEYS],
        "columns": [], "indexes": [], "constraints": [],
        "otherObjects": {"views": [], "triggers": [], "sequences": []},
    }


class ExportTests(unittest.TestCase):
    def test_identity(self):
        self.assertEqual(compare_snapshots(fixture(), fixture()), [])

    def test_equal_counts_do_not_hide_changed_quantity(self):
        changed = fixture()
        changed["tables"]["product_inventory"][0]["quantity"] = 0
        self.assertTrue(compare_snapshots(fixture(), changed))

    def test_missing_composition(self):
        changed = fixture()
        changed["tables"]["product_bundle_components"] = []
        changed["rowCounts"]["product_bundle_components"] = 0
        self.assertTrue(compare_snapshots(fixture(), changed))

    def test_equal_counts_do_not_hide_changed_id(self):
        changed = fixture()
        changed["tables"]["product_inventory"][0]["product_id"] = "another-leaf"
        self.assertEqual(len(compare_snapshots(fixture(), changed)), 3)

    def test_timestamp_preserved(self):
        changed = fixture()
        changed["tables"]["product_inventory"][0]["updated_at"] = "2026-01-02T00:00:00+00:00"
        self.assertEqual(compare_snapshots(fixture(), changed)[0]["fields"], ["updated_at"])

    def test_schema_changed(self):
        changed = fixture()
        changed["indexes"] = [{"indexname": "unexpected"}]
        self.assertTrue(compare_snapshots(fixture(), changed))

    def test_row_order_does_not_matter(self):
        baseline = fixture()
        baseline["tables"]["product_inventory"].append({"product_id": "other", "quantity": 3})
        baseline["rowCounts"]["product_inventory"] += 1
        changed = copy.deepcopy(baseline)
        changed["tables"]["product_inventory"].reverse()
        self.assertEqual(compare_snapshots(baseline, changed), [])

    def test_truncated_export_rejected(self):
        changed = fixture()
        changed["rowCounts"]["product_inventory"] += 1
        with self.assertRaises(ValueError):
            validate_snapshot(changed)

    def test_duplicate_key_rejected(self):
        changed = fixture()
        changed["tables"]["product_inventory"] *= 2
        changed["rowCounts"]["product_inventory"] = 2
        with self.assertRaises(ValueError):
            validate_snapshot(changed)

    def test_undisclosed_table_rejected(self):
        changed = fixture()
        changed["discoveredTables"].append({"schema": "public", "table": "extra"})
        with self.assertRaises(ValueError):
            validate_snapshot(changed)

    def test_orphan_order_rejected(self):
        changed = fixture()
        changed["tables"]["inventory_order_items"] = [{"order_id": "no-order", "product_id": "leaf", "quantity": 1}]
        changed["rowCounts"]["inventory_order_items"] = 1
        with self.assertRaises(ValueError):
            validate_snapshot(changed)

    def test_bundle_calculation(self):
        self.assertEqual(bundle_availability(fixture()), {"set": 2})

    def test_nested_bundle_shared_leaf(self):
        changed = fixture()
        changed["tables"]["product_bundle_components"].extend([
            {"bundle_product_id": "outer", "component_product_id": "set", "quantity_per_bundle": 1},
            {"bundle_product_id": "outer", "component_product_id": "leaf", "quantity_per_bundle": 2},
        ])
        self.assertEqual(bundle_availability(changed), {"outer": 1, "set": 2})

    def test_missing_component_stock(self):
        changed = fixture()
        changed["tables"]["product_inventory"] = []
        self.assertEqual(bundle_availability(changed), {"set": 0})

    def test_cycle_rejected(self):
        changed = fixture()
        changed["tables"]["product_bundle_components"].append(
            {"bundle_product_id": "leaf", "component_product_id": "set", "quantity_per_bundle": 1})
        with self.assertRaises(ValueError):
            bundle_availability(changed)

    def test_unsafe_paths(self):
        for name in ("../outside", "/absolute", "a\\b"):
            with self.assertRaises(ValueError):
                checked_path(".", name)

    def test_secret_patterns_reject_without_value_in_error(self):
        value = "synthetic" + "-credential-" + "12345678"
        text = "password" + " = '" + value + "'"
        with self.assertRaises(ValueError) as error:
            scan_text(text, "fixture.txt")
        self.assertNotIn(value, str(error.exception))
        scan_text("const password = process.env.ALTAMO_ADMIN_PASSWORD;", "source.ts")

    def test_archive_and_extracted_hashes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            data = b"synthetic catalogue content"
            manifest = {"coreArchive": "part.zip", "files": [{
                "path": "file.json", "bytes": len(data),
                "sha256": hashlib.sha256(data).hexdigest(), "archive": "part.zip"}]}
            with zipfile.ZipFile(root / "part.zip", "w") as archive:
                archive.writestr("file.json", data)
                archive.writestr("export/manifest.json", json.dumps(manifest))
            self.assertTrue(check_archives(manifest, root)["ok"])
            (root / "file.json").write_bytes(data)
            self.assertTrue(check_files(manifest, root)["ok"])
            (root / "file.json").write_bytes(b"changed")
            with self.assertRaises(ValueError):
                check_files(manifest, root)
            manifest["files"][0]["sha256"] = "0" * 64
            with self.assertRaises(ValueError):
                check_archives(manifest, root)


if __name__ == "__main__":
    unittest.main()
