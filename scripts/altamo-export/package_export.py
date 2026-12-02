"""Package an explicitly supplied one-time SELECT export and project files.

No database connection, credential access, migration or network calls.
This is a portable export, not a PostgreSQL backup or restore mechanism.
"""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import subprocess
import sys
import zipfile

from verify_export import (bundle_availability, canonical, check_archives, digest,
                           file_digest, validate_snapshot)


ROOT_FILES = {
    "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", ".npmrc", ".replit",
    ".gitignore", ".replitignore", ".gitattributes", "tsconfig.json", "tsconfig.base.json",
}
ROOTS = {
    "artifacts/altamo": {"src", "public", ".replit-artifact"},
    "artifacts/api-server": {"src", "test", ".replit-artifact"},
}
SUFFIXES = {".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".yaml", ".yml",
            ".html", ".css", ".toml", ".sh", ".py", ".md"}
BINARY = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".ico", ".ttf",
          ".woff", ".woff2", ".mp4"}
# Asset delivery accepts at most 100 MiB per file. Leave room for ZIP headers.
MAX_PART_BYTES = 95 * 1024 * 1024
SECRET_PATTERNS = [
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(r"\b(?:ghp|github_pat|sk_live|rk_live)_[A-Za-z0-9_]{16,}\b"),
    re.compile(r"(?:postgres(?:ql)?|mysql|redis)://[^/\s:]+:[^@\s]+@", re.I),
    re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b"),
    re.compile(r"""(?ix)
        \b(?:password|passwd|api_key|apikey|session_secret|access_token|auth_token|smtp_password)
        \b\s*['"]?\s*[:=]\s*['"]([^'"\n]{8,})['"]
    """),
]


def scan_text(data, name):
    for pattern in SECRET_PATTERNS:
        if pattern.search(data):
            raise ValueError(f"Possible embedded credential; export stopped (value not printed): {name}")


def sources(root):
    selected = set(ROOT_FILES)
    for prefix, trees in ROOTS.items():
        base = root / prefix
        for item in base.rglob("*"):
            rel = item.relative_to(base)
            if not item.is_file() or item.is_symlink():
                continue
            if any(part in {"node_modules", "dist", ".cache", "__pycache__"} for part in rel.parts):
                continue
            if item.name.endswith((".new", ".tsbuildinfo")):
                continue
            if len(rel.parts) == 1 or rel.parts[0] in trees:
                selected.add(item.relative_to(root).as_posix())
    for prefix in ("lib", "scripts/altamo-export"):
        for item in (root / prefix).rglob("*"):
            if item.is_file() and not item.is_symlink() and item.suffix in SUFFIXES:
                if not any(part in {"node_modules", "dist", "__pycache__"} for part in item.relative_to(root / prefix).parts):
                    selected.add(item.relative_to(root).as_posix())
    # Preserve the workspace referenced by the root typecheck without SMTP test tools.
    selected.update({"scripts/package.json", "scripts/tsconfig.json", "scripts/src/hello.ts",
                     "scripts/post-merge.sh", "docs/altamo-export-and-production.md"})
    return sorted(selected)


def build(root, output, snapshot_file):
    if output.exists() and list(output.glob("ALTAMO-*.zip")):
        raise ValueError("Output already contains archives; choose a new output directory")
    output.mkdir(parents=True, exist_ok=True)
    snapshot = json.loads(snapshot_file.read_text(encoding="utf-8"))
    validate_snapshot(snapshot)
    if snapshot.get("environment") != "development":
        raise ValueError("This package expects the confirmed Development export")
    catalogue = json.loads(subprocess.run(
        ["node", "scripts/altamo-export/catalogue.cjs", str(root)], cwd=root,
        check=True, capture_output=True, text=True).stdout)
    catalogue_file = output / "catalogue.json"
    catalogue_file.write_text(json.dumps(catalogue, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    original_sources = sources(root)
    resources = set(catalogue["images"])
    entries = {}
    for name in original_sources:
        filename = root / name
        if not filename.is_file() or filename.is_symlink():
            raise ValueError(f"Required source missing: {name}")
        if filename.suffix not in BINARY:
            text = filename.read_text(encoding="utf-8")
            scan_text(text, name)
            asset_imports = re.findall(r"""(?:from\s*|import\s*|url\(\s*)['"]@assets/([^'"\s)]+)""", text) if name.startswith("artifacts/") else []
            for asset in asset_imports:
                if ".." in Path(asset).parts:
                    raise ValueError("Unsafe asset reference")
                resources.add("attached_assets/" + asset)
        entries[name] = filename
    for name in sorted(resources):
        filename = root / name
        if not filename.is_file() or filename.is_symlink() or filename.stat().st_size == 0:
            raise ValueError(f"Missing or empty resource: {name}")
        if filename.suffix.lower() not in BINARY | {".svg"}:
            raise ValueError(f"Unexpected asset type: {name}")
        if filename.suffix.lower() == ".svg":
            scan_text(filename.read_text(encoding="utf-8"), name)
        entries[name] = filename
    entries["export/development-data.json"] = snapshot_file
    entries["export/catalogue.json"] = catalogue_file
    for name in ("export/development-data.json", "export/catalogue.json"):
        scan_text(entries[name].read_text(encoding="utf-8"), name)
    manifest = {
        "format": "altamo-portable-export-v1",
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "databaseEnvironment": "development",
        "databaseSnapshotAt": snapshot["snapshotAt"],
        "production": {"exported": False, "reason": "Authenticated Production access unavailable; no Production content verified."},
        "restorationTested": False,
        "coreArchive": "ALTAMO-01-code-and-data.zip",
        "catalogue": {key: catalogue[key] for key in ("productCount", "publicCount", "imageCount", "sha256")},
        "tableCounts": snapshot["rowCounts"],
        "tableSha256": {name: digest(rows) for name, rows in snapshot["tables"].items()},
        "bundleAvailability": bundle_availability(snapshot),
        "exclusions": [
            "Environment files, credentials, session state, logs and Git history",
            "Agent conversations, memory and private uploaded documents",
            "Unused uploads; mockup sandbox; dependencies and generated build output",
            "SMTP smoke-test tools and logs (not required to run the application)",
            "Production rows (access not authenticated)",
        ],
        "files": [],
    }
    media_number, media_size = 2, 0
    for name, filename in sorted(entries.items()):
        if name.startswith("attached_assets/"):
            if filename.stat().st_size > MAX_PART_BYTES:
                raise ValueError(f"Single resource exceeds safe download size: {name}")
            if media_size and media_size + filename.stat().st_size > MAX_PART_BYTES:
                media_number += 1
                media_size = 0
            archive = f"ALTAMO-{media_number:02}-photos.zip"
            media_size += filename.stat().st_size
        else:
            archive = manifest["coreArchive"]
        manifest["files"].append({"path": name, "bytes": filename.stat().st_size,
                                  "sha256": file_digest(filename), "archive": archive})
    (output / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for part in sorted({entry["archive"] for entry in manifest["files"]}):
        with zipfile.ZipFile(output / part, "w", compression=zipfile.ZIP_STORED, allowZip64=True) as archive:
            for entry in manifest["files"]:
                if entry["archive"] == part:
                    archive.write(entries[entry["path"]], entry["path"])
            if part == manifest["coreArchive"]:
                archive.write(output / "manifest.json", "export/manifest.json")
        if (output / part).stat().st_size > 100 * 1024 * 1024:
            raise ValueError(f"ZIP exceeds asset download limit: {part}")
    verification = check_archives(manifest, output)
    archives = [{"file": filename.name, "bytes": filename.stat().st_size, "sha256": file_digest(filename)}
                for filename in sorted(output.glob("ALTAMO-*.zip"))]
    (output / "SHA256SUMS.txt").write_text(
        "".join(f"{item['sha256']}  {item['file']}\n" for item in archives)
        + f"{file_digest(output / 'manifest.json')}  manifest.json\n", encoding="utf-8")
    report = {"archiveVerification": verification, "archives": archives,
              "catalogue": manifest["catalogue"], "tableCounts": manifest["tableCounts"],
              "bundleAvailability": manifest["bundleAvailability"],
              "files": len(entries), "assetFiles": len(resources),
              "embeddedCredentialPatternMatches": 0, "databaseRestoreTested": False,
              "productionCompared": False,
              "secretScanLimit": "Pattern checks on allowed text files only; no environment secret values accessed."}
    (output / "verification-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("."))
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--snapshot", type=Path, required=True)
    args = parser.parse_args()
    try:
        build(args.root.resolve(), args.output.resolve(), args.snapshot.resolve())
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        # subprocess output may contain source literals; never print it.
        print(f"Export failed: {type(error).__name__}: " + (str(error) if not isinstance(error, subprocess.CalledProcessError) else "Catalogue inspection failed"), file=sys.stderr)
        sys.exit(1)
