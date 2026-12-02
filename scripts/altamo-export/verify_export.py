"""Offline, read-only integrity checks. Never connects to a database."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import sys
import zipfile


TABLE_KEYS = {
    "product_inventory": ("product_id",),
    "product_bundle_components": ("bundle_product_id", "component_product_id"),
    "inventory_orders": ("id",),
    "inventory_order_items": ("order_id", "product_id"),
    "inventory_order_allocations": ("order_id", "product_id"),
    "order_email_notifications": ("id",),
}


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def load(filename):
    return json.loads(Path(filename).read_text(encoding="utf-8"))


def checked_path(root, name):
    relative = PurePosixPath(name)
    if relative.is_absolute() or ".." in relative.parts or "\\" in name:
        raise ValueError("Unsafe path in manifest")
    root = Path(root).resolve()
    result = (root / name).resolve()
    if not result.is_relative_to(root):
        raise ValueError("Path escapes root")
    return result


def file_digest(filename):
    hasher = hashlib.sha256()
    with open(filename, "rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            hasher.update(chunk)
    return hasher.hexdigest()


def table_map(snapshot, name):
    rows = snapshot["tables"][name]
    if len(rows) != snapshot["rowCounts"][name]:
        raise ValueError(f"Truncated table: {name}")
    result = {}
    for row in rows:
        key = tuple(row[field] for field in TABLE_KEYS[name])
        if key in result:
            raise ValueError(f"Duplicate key in {name}")
        result[key] = row
    return result


def validate_snapshot(snapshot):
    if snapshot.get("format") != "altamo-readonly-export-v1":
        raise ValueError("Unrecognized database export format")
    if set(snapshot["tables"]) != set(TABLE_KEYS) or set(snapshot["rowCounts"]) != set(TABLE_KEYS):
        raise ValueError("Missing or unexpected tables")
    expected = sorted(("public", name) for name in TABLE_KEYS)
    discovered = sorted((row["schema"], row["table"]) for row in snapshot["discoveredTables"])
    if discovered != expected:
        raise ValueError("Table discovery does not match export")
    if any(snapshot["otherObjects"].get(name) for name in ("views", "sequences", "triggers")):
        raise ValueError("Additional objects require manual review")
    for name in TABLE_KEYS:
        table_map(snapshot, name)
    for row in snapshot["tables"]["product_inventory"]:
        if type(row["quantity"]) is not int or row["quantity"] < 0:
            raise ValueError("Invalid stock")
    for row in snapshot["tables"]["product_bundle_components"]:
        if (type(row["quantity_per_bundle"]) is not int or row["quantity_per_bundle"] <= 0
                or row["bundle_product_id"] == row["component_product_id"]):
            raise ValueError("Invalid bundle component")
    order_ids = {row["id"] for row in snapshot["tables"]["inventory_orders"]}
    for name in ("inventory_order_items", "inventory_order_allocations", "order_email_notifications"):
        for row in snapshot["tables"][name]:
            if row["order_id"] not in order_ids:
                raise ValueError(f"Orphan order reference in {name}")
            if "quantity" in row and (type(row["quantity"]) is not int or row["quantity"] <= 0):
                raise ValueError(f"Invalid quantity in {name}")
    bundle_availability(snapshot)


def bundle_availability(snapshot):
    stock = {row["product_id"]: row["quantity"] for row in snapshot["tables"]["product_inventory"]}
    bundles = {}
    for row in snapshot["tables"]["product_bundle_components"]:
        bundles.setdefault(row["bundle_product_id"], []).append(row)

    def expand(product, path):
        if product in path:
            raise ValueError("Bundle composition cycle")
        if product not in bundles:
            return {product: 1}
        needs = {}
        for component in bundles[product]:
            for leaf, quantity in expand(component["component_product_id"], path | {product}).items():
                needs[leaf] = needs.get(leaf, 0) + quantity * component["quantity_per_bundle"]
                if needs[leaf] > 9007199254740991:
                    raise ValueError("Bundle quantity overflow")
        return needs

    return {
        product: min(stock.get(leaf, 0) // quantity for leaf, quantity in expand(product, set()).items())
        for product in sorted(bundles)
    }


def compare_snapshots(baseline, candidate):
    validate_snapshot(baseline)
    validate_snapshot(candidate)
    differences = []
    for name in TABLE_KEYS:
        before, after = table_map(baseline, name), table_map(candidate, name)
        for key in sorted(before.keys() | after.keys()):
            if key not in before:
                differences.append({"table": name, "key": key, "kind": "unexpected_row"})
            elif key not in after:
                differences.append({"table": name, "key": key, "kind": "missing_row"})
            elif canonical(before[key]) != canonical(after[key]):
                fields = sorted(k for k in before[key].keys() | after[key].keys()
                                if k not in before[key] or k not in after[key] or canonical(before[key][k]) != canonical(after[key][k]))
                differences.append({"table": name, "key": key, "kind": "changed_fields", "fields": fields})
    for name in ("columns", "constraints", "indexes", "otherObjects"):
        if canonical(baseline[name]) != canonical(candidate[name]):
            differences.append({"kind": "schema_difference", "section": name})
    if bundle_availability(baseline) != bundle_availability(candidate):
        differences.append({"kind": "bundle_availability_difference"})
    return differences


def check_archives(manifest, directory):
    checked = 0
    for part in sorted({entry["archive"] for entry in manifest["files"]}):
        with zipfile.ZipFile(checked_path(directory, part)) as archive:
            expected = {entry["path"]: entry for entry in manifest["files"] if entry["archive"] == part}
            members = archive.namelist()
            permitted = set(expected) | ({"export/manifest.json"} if part == manifest["coreArchive"] else set())
            if len(members) != len(set(members)) or set(members) != permitted:
                raise ValueError(f"Unexpected or missing ZIP entries: {part}")
            for name, info in expected.items():
                checked_path(directory, name)
                hasher = hashlib.sha256()
                size = 0
                with archive.open(name) as stream:
                    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                        hasher.update(chunk)
                        size += len(chunk)
                if size != info["bytes"] or hasher.hexdigest() != info["sha256"]:
                    raise ValueError(f"Archive content mismatch: {name}")
                checked += 1
            if "export/manifest.json" in members:
                if json.loads(archive.read("export/manifest.json")) != manifest:
                    raise ValueError("Embedded manifest mismatch")
    return {"ok": True, "checkedFiles": checked}


def check_files(manifest, root):
    for item in manifest["files"]:
        filename = checked_path(root, item["path"])
        if not filename.is_file() or filename.stat().st_size != item["bytes"] or file_digest(filename) != item["sha256"]:
            raise ValueError(f"Missing or changed file: {item['path']}")
    return {"ok": True, "checkedFiles": len(manifest["files"])}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    for command in ("archives", "files"):
        cli = sub.add_parser(command)
        cli.add_argument("manifest")
        cli.add_argument("root")
    cli = sub.add_parser("compare")
    cli.add_argument("baseline")
    cli.add_argument("candidate")
    cli.add_argument("--require-production", action="store_true")
    cli.add_argument("--baseline-catalogue")
    cli.add_argument("--candidate-catalogue")
    args = parser.parse_args()
    try:
        if args.command == "archives":
            report = check_archives(load(args.manifest), args.root)
        elif args.command == "files":
            report = check_files(load(args.manifest), args.root)
        else:
            baseline, candidate = load(args.baseline), load(args.candidate)
            if args.require_production and candidate.get("environment") != "production":
                raise ValueError("Candidate must be explicitly labelled production by the authenticated export operator")
            if (args.baseline_catalogue is None) != (args.candidate_catalogue is None):
                raise ValueError("Both catalogue files are required")
            differences = compare_snapshots(baseline, candidate)
            if args.baseline_catalogue:
                if canonical(load(args.baseline_catalogue)) != canonical(load(args.candidate_catalogue)):
                    differences.append({"kind": "catalogue_difference"})
            report = {"ok": not differences, "differences": differences,
                      "rowCounts": candidate["rowCounts"],
                      "bundleAvailability": bundle_availability(candidate),
                      "note": "Comparison of supplied files only; environment labels are not proof of their origin."}
        print(json.dumps(report, indent=2, ensure_ascii=False))
        return 0 if report["ok"] else 1
    except (ValueError, KeyError, TypeError, OSError, zipfile.BadZipFile) as error:
        print(json.dumps({"ok": False, "error": str(error)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    sys.exit(main())
