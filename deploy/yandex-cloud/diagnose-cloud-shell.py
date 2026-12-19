#!/usr/bin/env python3
"""Safely diagnose and bootstrap the ALTAMO VM from an authorized YC Cloud Shell.

Checks are read-only first. The only automatic network change is a TCP/22 rule
for the current Cloud Shell IPv4 /32 on the dedicated altamo-security group.
SSH uses the current Yandex Cloud OS Login profile through `yc compute ssh`;
the script never asks for or resets a local Ubuntu password.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import ipaddress
import json
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import textwrap
import urllib.request
from pathlib import Path
from typing import Any


DEFAULT_INSTANCE = "altamo-api"
DEFAULT_EXPECTED_IP = "84.252.135.184"
INSTALLER_URL = "https://paste.rs/o6AOK"
INSTALLER_SHA256 = "c4f602507412446c1c70afc7ed25eb13da5486ad34a398589165762a422848f4"
SSH_PORT = 22
WEB_PORTS = (80, 443)


def value(obj: dict[str, Any], *names: str, default: Any = None) -> Any:
    for name in names:
        if name in obj:
            return obj[name]
        camel = name.split("_")[0] + "".join(part.title() for part in name.split("_")[1:])
        if camel in obj:
            return obj[camel]
    return default


def run_yc(*args: str) -> Any:
    result = subprocess.run(
        ["yc", *args, "--format", "json"],
        check=False,
        capture_output=True,
        text=True,
        timeout=30,
    )
    if result.returncode != 0:
        # Do not print raw CLI errors; they can contain account or request details.
        raise RuntimeError(f"Yandex Cloud CLI failed for: yc {' '.join(args)}")
    try:
        return json.loads(result.stdout)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"Yandex Cloud CLI returned invalid JSON for: yc {' '.join(args)}") from exc


def run_yc_update(*args: str) -> None:
    result = subprocess.run(
        ["yc", *args, "--format", "json"],
        check=False,
        capture_output=True,
        text=True,
        timeout=60,
    )
    if result.returncode != 0:
        raise RuntimeError("Yandex Cloud refused the narrowly scoped SSH rule update.")


def get_cloud_shell_ip() -> str | None:
    try:
        request = urllib.request.Request(
            "https://api.ipify.org",
            headers={"User-Agent": "ALTAMO-CloudShell-Diagnostics/1.0"},
        )
        with urllib.request.urlopen(request, timeout=5) as response:
            candidate = response.read(128).decode("ascii", errors="strict").strip()
        address = ipaddress.ip_address(candidate)
        return str(address) if address.version == 4 else None
    except Exception:
        return None


def list_values(value_obj: Any) -> list[Any]:
    if isinstance(value_obj, list):
        return value_obj
    if isinstance(value_obj, dict):
        for key in ("cidr_blocks", "cidrBlocks", "values"):
            candidate = value_obj.get(key)
            if isinstance(candidate, list):
                return candidate
    return []


def public_ip(interface: dict[str, Any]) -> str | None:
    primary = value(interface, "primary_v4_address", "primary_v4_address") or {}
    nat = value(primary, "one_to_one_nat", "one_to_one_nat") or {}
    return value(nat, "address", "address")


def port_range(rule: dict[str, Any]) -> tuple[int, int]:
    ports = value(rule, "ports", "port_range", "port_range") or {}
    start = value(ports, "from_port", "from_port", default=1)
    end = value(ports, "to_port", "to_port", default=65535)
    try:
        return int(start), int(end)
    except (TypeError, ValueError):
        return 1, 65535


def rule_allows(rule: dict[str, Any], port: int, source_ip: str | None) -> bool:
    direction = str(value(rule, "direction", default="")).upper()
    protocol = str(value(rule, "protocol_name", "protocol", default="")).upper()
    if direction not in ("INGRESS", "INBOUND"):
        return False
    if protocol not in ("TCP", "ANY", "ALL", "6", ""):
        return False
    first, last = port_range(rule)
    if not first <= port <= last:
        return False

    cidrs = list_values(value(rule, "v4_cidr_blocks", "v4_cidr_blocks", default=[]))
    if not cidrs:
        return False
    if source_ip is None:
        return any(str(cidr).strip() == "0.0.0.0/0" for cidr in cidrs)
    address = ipaddress.ip_address(source_ip)
    for cidr in cidrs:
        try:
            if address in ipaddress.ip_network(str(cidr), strict=False):
                return True
        except ValueError:
            continue
    return False


def rule_allows_from_any_ip(rule: dict[str, Any], port: int) -> bool:
    if rule_allows(rule, port, None):
        return True
    direction = str(value(rule, "direction", default="")).upper()
    protocol = str(value(rule, "protocol_name", "protocol", default="")).upper()
    first, last = port_range(rule)
    if direction not in ("INGRESS", "INBOUND") or protocol not in ("TCP", "ANY", "ALL", "6", ""):
        return False
    if not first <= port <= last:
        return False
    cidrs = list_values(value(rule, "v6_cidr_blocks", default=[]))
    return any(str(cidr).strip() == "::/0" for cidr in cidrs)


def cidr_set_covers_all(values: list[Any], version: int) -> bool:
    networks = []
    for item in values:
        try:
            network = ipaddress.ip_network(str(item).strip(), strict=False)
        except ValueError:
            continue
        if network.version == version:
            networks.append(network)
    return any(network.prefixlen == 0 for network in ipaddress.collapse_addresses(networks))


def group_allows_ssh_from_any_ip(rules: list[dict[str, Any]]) -> bool:
    ipv4_cidrs: list[Any] = []
    ipv6_cidrs: list[Any] = []
    for rule in rules:
        direction = str(value(rule, "direction", default="")).upper()
        protocol = str(value(rule, "protocol_name", "protocol", default="")).upper()
        first, last = port_range(rule)
        if direction not in ("INGRESS", "INBOUND"):
            continue
        if protocol not in ("TCP", "ANY", "ALL", "6", "") or not first <= SSH_PORT <= last:
            continue
        ipv4_cidrs.extend(list_values(value(rule, "v4_cidr_blocks", default=[])))
        ipv6_cidrs.extend(list_values(value(rule, "v6_cidr_blocks", default=[])))
    return cidr_set_covers_all(ipv4_cidrs, 4) or cidr_set_covers_all(ipv6_cidrs, 6)


def is_tcp_22_rule(rule: dict[str, Any]) -> bool:
    direction = str(value(rule, "direction", default="")).upper()
    protocol = str(value(rule, "protocol_name", "protocol", default="")).upper()
    return direction in ("INGRESS", "INBOUND") and protocol in ("TCP", "6") and port_range(rule) == (22, 22)


def is_exact_public_ssh_rule(rule: dict[str, Any]) -> bool:
    return is_tcp_22_rule(rule) and list_values(
        value(rule, "v4_cidr_blocks", "v4_cidr_blocks", default=[]),
    ) == ["0.0.0.0/0"]


def valid_cloud_shell_cidr(source_ip: str | None) -> str | None:
    if source_ip is None:
        return None
    try:
        address = ipaddress.ip_address(source_ip)
    except ValueError:
        return None
    return f"{address}/32" if address.version == 4 else None


def verify_installer_link() -> None:
    request = urllib.request.Request(
        INSTALLER_URL,
        headers={"User-Agent": "ALTAMO-CloudShell-Diagnostics/1.0"},
    )
    with urllib.request.urlopen(request, timeout=15) as response:
        content = response.read(1_000_001)
    if len(content) > 1_000_000:
        raise RuntimeError("Temporary installer exceeds the expected size.")
    if hashlib.sha256(content).hexdigest() != INSTALLER_SHA256:
        raise RuntimeError("Temporary installer checksum does not match; no cloud changes were made.")
    if not content.startswith(b"#!/usr/bin/env bash"):
        raise RuntimeError("Temporary installer content is not the reviewed shell script.")


def extract_certificate_login(certificate_details: str) -> str | None:
    lines = certificate_details.splitlines()
    for index, line in enumerate(lines):
        if not line.strip().startswith("Principals:"):
            continue
        inline = line.split(":", 1)[1].strip()
        if inline:
            return inline.split()[0]
        for candidate in lines[index + 1:]:
            if not candidate.strip():
                continue
            if candidate[:1].isspace():
                return candidate.strip().split()[0]
            break
    return None


def update_restricted_ssh_rules(
    group_id: str,
    source_cidr: str,
    add_rule: bool,
    delete_rule_ids: list[str],
) -> None:
    command = ["vpc", "security-group", "update-rules", "--id", group_id]
    if add_rule:
        command.extend([
            "--add-rule",
            f"direction=ingress,protocol=tcp,port=22,v4-cidrs={source_cidr},description=ALTAMO-CloudShell",
        ])
    for rule_id in delete_rule_ids:
        command.extend(["--delete-rule-id", rule_id])
    run_yc_update(*command)


def vm_uses_other_security_group(instance_id: str, group_id: str) -> bool:
    instances = run_yc("compute", "instance", "list")
    if not isinstance(instances, list):
        raise RuntimeError("Unexpected VM list response while checking security-group sharing.")
    for candidate in instances:
        candidate_id = str(value(candidate, "id", default=""))
        if not candidate_id or candidate_id == instance_id:
            continue
        details = run_yc("compute", "instance", "get", "--id", candidate_id)
        interfaces = value(details, "network_interfaces", "network_interfaces", default=[]) or []
        if any(
            group_id in [str(group) for group in (value(interface, "security_group_ids", default=[]) or [])]
            for interface in interfaces
        ):
            return True
    return False


def tcp_probe(host: str, port: int) -> tuple[str, str | None]:
    try:
        with socket.create_connection((host, port), timeout=5) as connection:
            if port == SSH_PORT:
                connection.settimeout(3)
                try:
                    banner = connection.recv(256).decode("ascii", errors="replace").strip()
                except socket.timeout:
                    return "CONNECTED, no SSH banner", None
                if banner.startswith("SSH-"):
                    return "CONNECTED, SSH banner received", banner
                return "CONNECTED, unexpected/empty banner", banner or None
            return "CONNECTED", None
    except ConnectionRefusedError:
        return "REFUSED", None
    except socket.timeout:
        return "TIMEOUT", None
    except OSError as exc:
        return f"ERROR ({exc.__class__.__name__})", None


def resolve_domain(domain: str) -> list[str]:
    try:
        return sorted(
            {
                item[4][0]
                for item in socket.getaddrinfo(domain, None, socket.AF_INET, socket.SOCK_STREAM)
            }
        )
    except OSError:
        return []


def remote_bootstrap_command(source_cidr: str) -> str:
    script = f"""#!/usr/bin/env bash
set -euo pipefail
APP_DIR=/opt/altamo
REPO=alinatamoyan25-cloud/altmo
BRANCH=prod-ru
SSH_CIDR='{source_cidr}'
INSTALLER_URL='{INSTALLER_URL}'
INSTALLER_SHA256='{INSTALLER_SHA256}'
STEP=preflight
trap 'status=$?; echo REMOTE_RESULT=FAILED_${{STEP}}_$status; exit "$status"' ERR

if ! sudo -n true 2>/dev/null; then
  echo REMOTE_RESULT=OS_LOGIN_SUDO_REQUIRED
  exit 20
fi

sudo apt-get update -qq
sudo apt-get install -y -qq ca-certificates curl git openssh-client
sudo install -d -m 700 /root/.ssh
KEY=/root/.ssh/altamo-deploy
if [[ -s "$APP_DIR/.ssh/deploy_key" ]]; then
  KEY="$APP_DIR/.ssh/deploy_key"
fi
if [[ ! -s "$KEY" ]]; then
  sudo ssh-keygen -t ed25519 -N "" -C "altamo-api-readonly" -f "$KEY" >/dev/null
fi
sudo chmod 600 "$KEY"
sudo chmod 644 "$KEY.pub"
GIT_SSH_COMMAND="ssh -i $KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o BatchMode=yes"

if [[ -e "$APP_DIR/.git" ]]; then
  if [[ -n "$(sudo git -C "$APP_DIR" status --porcelain)" ]]; then
    echo REMOTE_RESULT=LOCAL_REPOSITORY_CHANGES
    exit 21
  fi
  sudo git -C "$APP_DIR" remote set-url origin "git@github.com:$REPO.git"
  if ! sudo env GIT_SSH_COMMAND="$GIT_SSH_COMMAND" git -C "$APP_DIR" fetch --quiet origin "$BRANCH"; then
    echo REMOTE_RESULT=GITHUB_DEPLOY_KEY_REQUIRED
    printf 'DEPLOY_KEY_PUBLIC='
    sudo cat "$KEY.pub"
    exit 22
  fi
  if ! sudo git -C "$APP_DIR" cat-file -e "origin/$BRANCH:artifacts/api-server/src/routes/robokassa.ts"; then
    echo REMOTE_RESULT=RUSSIAN_BRANCH_NOT_READY
    exit 24
  fi
  sudo git -C "$APP_DIR" checkout -B "$BRANCH" "origin/$BRANCH" --quiet
elif [[ -d "$APP_DIR" ]] && [[ -n "$(sudo find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name '.ssh' -print -quit)" ]]; then
  echo REMOTE_RESULT=APP_DIRECTORY_NOT_EMPTY
  exit 23
else
  STAGING_DIR="$(sudo mktemp -d /tmp/altamo-bootstrap.XXXXXX)"
  if ! sudo env GIT_SSH_COMMAND="$GIT_SSH_COMMAND" git clone \\
    --branch "$BRANCH" --depth 1 --filter=blob:none --sparse \\
    "git@github.com:$REPO.git" "$STAGING_DIR/source"; then
    sudo rm -rf "$STAGING_DIR"
    echo REMOTE_RESULT=GITHUB_DEPLOY_KEY_REQUIRED
    printf 'DEPLOY_KEY_PUBLIC='
    sudo cat "$KEY.pub"
    exit 22
  fi
  if ! sudo git -C "$STAGING_DIR/source" cat-file -e "$BRANCH:artifacts/api-server/src/routes/robokassa.ts"; then
    sudo rm -rf "$STAGING_DIR"
    echo REMOTE_RESULT=RUSSIAN_BRANCH_NOT_READY
    exit 24
  fi
  sudo mkdir -p "$APP_DIR"
  sudo cp -a "$STAGING_DIR/source/." "$APP_DIR/"
  sudo rm -rf "$STAGING_DIR"
  sudo git -C "$APP_DIR" sparse-checkout set \\
    artifacts/api-server lib/db lib/api-zod deploy/yandex-cloud artifacts/altamo/src/data
fi

sudo install -d -m 700 "$APP_DIR/.ssh"
sudo install -m 600 "$KEY" "$APP_DIR/.ssh/deploy_key"
sudo install -m 644 "$KEY.pub" "$APP_DIR/.ssh/deploy_key.pub"
sudo chown -R root:root "$APP_DIR/.ssh"
STEP=installer
sudo curl --fail --location --silent --show-error "$INSTALLER_URL" -o /tmp/altamo-install.sh
printf '%s  %s\\n' "$INSTALLER_SHA256" /tmp/altamo-install.sh | sudo sha256sum --check --status
sudo chmod 700 /tmp/altamo-install.sh
sudo env ALTAMO_SSH_SOURCE_CIDR="$SSH_CIDR" bash /tmp/altamo-install.sh
sudo rm -f /tmp/altamo-install.sh
if [[ "$KEY" == /root/.ssh/altamo-deploy ]]; then
  sudo rm -f "$KEY" "$KEY.pub"
fi
echo REMOTE_RESULT=INSTALL_COMPLETE
"""
    encoded = base64.b64encode(textwrap.dedent(script).encode("utf-8")).decode("ascii")
    return f"printf %s {encoded} | base64 -d | bash"


def run_os_login_install(name: str, vm_ip: str, source_cidr: str) -> tuple[int, str, str]:
    try:
        with tempfile.TemporaryDirectory(prefix="altamo-yc-oslogin-") as temp_dir:
            exported = subprocess.run(
                [
                    "yc", "compute", "ssh", "certificate", "export",
                    "--name", name,
                    "--public-address",
                    "--directory", temp_dir,
                ],
                check=False,
                capture_output=True,
                text=True,
                timeout=60,
            )
            if exported.returncode != 0:
                return exported.returncode, "", exported.stderr or "OS_LOGIN_CERTIFICATE_EXPORT_FAILED"

            certificates = sorted(Path(temp_dir).glob("*-cert.pub"))
            if len(certificates) != 1:
                return 2, "", "OS_LOGIN_CERTIFICATE_FILE_NOT_FOUND"
            certificate = certificates[0]
            private_key = Path(temp_dir) / certificate.name.removesuffix("-cert.pub")
            if not private_key.is_file():
                return 2, "", "OS_LOGIN_PRIVATE_KEY_FILE_NOT_FOUND"

            inspection = subprocess.run(
                ["ssh-keygen", "-L", "-f", str(certificate)],
                check=False,
                capture_output=True,
                text=True,
                timeout=15,
            )
            if inspection.returncode != 0:
                return 2, "", "OS_LOGIN_CERTIFICATE_INSPECTION_FAILED"
            login = extract_certificate_login(inspection.stdout)
            if not login:
                return 2, "", "OS_LOGIN_CERTIFICATE_HAS_NO_LOGIN"

            ssh_command = [
                "ssh",
                "-i", str(private_key),
                "-o", f"CertificateFile={certificate}",
                "-o", "IdentitiesOnly=yes",
                "-o", "BatchMode=yes",
                "-o", "ConnectTimeout=10",
                "-o", "StrictHostKeyChecking=accept-new",
                "-o", f"UserKnownHostsFile={Path(temp_dir) / 'known_hosts'}",
                f"{login}@{vm_ip}",
                "bash -s",
            ]
            result = subprocess.run(
                ssh_command,
                input=remote_bootstrap_command(source_cidr),
                check=False,
                capture_output=True,
                text=True,
                timeout=1800,
            )
            return result.returncode, result.stdout, result.stderr
    except subprocess.TimeoutExpired:
        return 124, "", "TIMEOUT"


def summarize_remote_result(return_code: int, stdout: str, stderr: str) -> None:
    combined = f"{stdout}\n{stderr}"
    markers = [
        line.strip()
        for line in combined.splitlines()
        if line.startswith("REMOTE_RESULT=") or line.startswith("DEPLOY_KEY_PUBLIC=ssh-")
    ]
    for marker in markers:
        print(marker)
    if return_code == 0 and "REMOTE_RESULT=INSTALL_COMPLETE" in combined:
        print("Remote installer: completed.")
        return
    if markers:
        print("Remote installer: stopped safely before an unverified step.")
        return
    if return_code == 124 or "TIMEOUT" in stderr:
        print("Remote installer: connection or installation timed out.")
    elif any(term in combined.lower() for term in ("os_login_", "compute.oslogin", "os login", "permission denied", "authentication failed")):
        print("Remote SSH: OS Login authentication failed; check the default OS Login profile and compute.osLogin/compute.osAdminLogin access.")
    else:
        print(f"Remote installer: did not complete (exit {return_code}); raw output was suppressed to avoid exposing server secrets.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Yandex Cloud diagnostics and narrowly scoped ALTAMO bootstrap.")
    parser.add_argument("--name", default=DEFAULT_INSTANCE, help="Exact VM name (default: altamo-api)")
    parser.add_argument(
        "--expected-ip",
        default=DEFAULT_EXPECTED_IP,
        help="Expected external IPv4 address (default: 84.252.135.184)",
    )
    parser.add_argument("--check-only", action="store_true", help="Run checks without changing rules or connecting to the VM.")
    args = parser.parse_args()

    if shutil.which("yc") is None:
        print("ERROR: yc CLI not found. Run this in the authorized Yandex Cloud Shell.")
        return 2
    if shutil.which("python3") is None:
        print("ERROR: python3 is required.")
        return 2
    if not INSTALLER_URL.startswith("https://paste.rs/") or not re.fullmatch(r"[a-f0-9]{64}", INSTALLER_SHA256):
        print("ERROR: verified installer URL/checksum are not configured in this temporary script.")
        return 2

    try:
        verify_installer_link()
    except (OSError, RuntimeError) as exc:
        print(f"ERROR: installer verification failed before cloud changes: {exc}")
        return 2

    print("ALTAMO Cloud Shell diagnostics")
    print("Read-only checks run first. Any SSH rule added is limited to this Cloud Shell IPv4 /32.")
    print(f"Looking up VM: {args.name}")

    try:
        instances = run_yc("compute", "instance", "list")
        if not isinstance(instances, list):
            raise RuntimeError("Unexpected VM list response.")
        matches = [item for item in instances if value(item, "name") == args.name]
        if len(matches) != 1:
            print(f"ERROR: expected one VM named {args.name}; found {len(matches)}.")
            return 2

        instance = run_yc("compute", "instance", "get", "--id", str(value(matches[0], "id")))
        status = str(value(instance, "status", default="UNKNOWN"))
        interfaces = value(instance, "network_interfaces", "network_interfaces", default=[]) or []
        print(f"VM status: {status}")
        if status != "RUNNING":
            print("SAFE STOP: VM is not reported as RUNNING; no network changes or remote commands were attempted.")
            return 2

        interface_details: list[tuple[str | None, str | None, list[str]]] = []
        for interface in interfaces:
            ip = public_ip(interface)
            subnet_id = value(interface, "subnet_id", "subnet_id")
            groups = value(interface, "security_group_ids", "security_group_ids", default=[]) or []
            interface_details.append((ip, subnet_id, [str(group) for group in groups]))
            print(
                "Interface: "
                f"public_ip={ip or 'none'}, "
                f"subnet_id={subnet_id or 'unknown'}, "
                f"security_groups={','.join(map(str, groups)) or 'none'}"
            )

        ips = [ip for ip, _, _ in interface_details if ip]
        vm_ip = args.expected_ip if args.expected_ip in ips else (ips[0] if len(ips) == 1 else None)
        if args.expected_ip in ips:
            print(f"External IP: MATCH ({args.expected_ip})")
        elif not ips:
            print(f"External IP: MISSING (expected {args.expected_ip})")
        elif len(ips) == 1:
            print(f"External IP: MISMATCH (expected {args.expected_ip}, found {ips[0]})")
        else:
            print(f"External IP: ambiguous ({', '.join(ips)}); expected {args.expected_ip}")

        source_ip = get_cloud_shell_ip()
        print(f"Cloud Shell public egress IP: {source_ip or 'could not determine'}")
        if source_ip is None:
            print("NOTE: The IP check uses api.ipify.org; it failed, so SSH source-rule matching is unknown.")

        if args.expected_ip not in ips or len(ips) != 1:
            print("SAFE STOP: VM public IP is missing, ambiguous, or different from the expected address.")
            return 2

        attached_group_ids = sorted({group for _, _, groups in interface_details for group in groups})
        all_rules: list[dict[str, Any]] = []
        group_details: dict[str, tuple[str, list[dict[str, Any]]]] = {}
        if not attached_group_ids:
            print("Security groups: none attached; no group rules can be evaluated.")
        for group_id in attached_group_ids:
            group = run_yc("vpc", "security-group", "get", "--id", group_id)
            group_name = value(group, "name", default=group_id)
            rules = value(group, "rules", default=[]) or []
            group_details[group_id] = (str(group_name), rules)
            print(f"Security group {group_name} ({group_id}):")
            if not rules:
                print("  no rules returned")
            for rule in rules:
                direction = str(value(rule, "direction", default="?")).upper()
                protocol = str(value(rule, "protocol_name", "protocol", default="?")).upper()
                start, end = port_range(rule)
                cidrs = list_values(value(rule, "v4_cidr_blocks", "v4_cidr_blocks", default=[]))
                print(
                    f"  {direction} {protocol} ports {start}-{end} "
                    f"from {', '.join(map(str, cidrs)) or 'no IPv4 CIDRs shown'}"
                )
                all_rules.append(rule)

        source_cidr = valid_cloud_shell_cidr(source_ip)
        if not source_cidr:
            print("SSH security-group rule match: unknown until the Cloud Shell egress IP is known.")
            return 2

        target_groups = [
            group_id
            for group_id, (group_name, _) in group_details.items()
            if group_name == "altamo-security"
        ]
        if len(target_groups) != 1:
            print(f"SAFE STOP: expected exactly one attached altamo-security group; found {len(target_groups)}.")
            return 2

        broad_group_ids = [
            group_id
            for group_id, (_, rules) in group_details.items()
            if group_allows_ssh_from_any_ip(rules)
        ]
        unsafe_other_groups = [group_id for group_id in broad_group_ids if group_id != target_groups[0]]
        if unsafe_other_groups:
            print("SAFE STOP: another attached security group already allows SSH from all IPv4 sources; no rule was changed.")
            return 2

        target_group_id = target_groups[0]
        target_group_name, target_rules = group_details[target_group_id]
        source_allowed = any(rule_allows(rule, SSH_PORT, source_ip) for rule in target_rules)
        broad_rules = [rule for rule in target_rules if rule_allows_from_any_ip(rule, SSH_PORT)]
        exact_broad_rules = [rule for rule in broad_rules if is_exact_public_ssh_rule(rule)]
        if broad_rules and len(exact_broad_rules) != len(broad_rules):
            print("SAFE STOP: an SSH rule includes broader ports or ranges and cannot be narrowed automatically.")
            return 2
        if group_allows_ssh_from_any_ip(target_rules):
            exact_ids = {str(value(rule, "id")) for rule in exact_broad_rules}
            remaining_rules = [rule for rule in target_rules if str(value(rule, "id")) not in exact_ids]
            if group_allows_ssh_from_any_ip(remaining_rules):
                print("SAFE STOP: remaining SSH ranges together cover the public internet; no rule was changed.")
                return 2

        needs_add = not source_allowed
        needs_narrow = bool(exact_broad_rules)
        if needs_add or needs_narrow:
            if args.check_only:
                print(f"Check-only: would restrict TCP/22 to {source_cidr}; no rule was changed.")
            else:
                if vm_uses_other_security_group(str(value(instance, "id")), target_group_id):
                    print("SAFE STOP: altamo-security is shared by another VM; no SSH rule was changed.")
                    return 2
                delete_ids = [str(value(rule, "id")) for rule in exact_broad_rules]
                if any(rule_id in ("None", "") for rule_id in delete_ids):
                    print("SAFE STOP: Yandex did not return SSH rule IDs, so an existing broad rule cannot be replaced safely.")
                    return 2
                print(f"Applying narrow TCP/22 access: {source_cidr} on {target_group_name}.")
                update_restricted_ssh_rules(target_group_id, source_cidr, needs_add or needs_narrow, delete_ids)
                updated_group = run_yc("vpc", "security-group", "get", "--id", target_group_id)
                target_rules = value(updated_group, "rules", default=[]) or []
                if not any(rule_allows(rule, SSH_PORT, source_ip) for rule in target_rules):
                    print("SAFE STOP: Yandex Cloud did not confirm the required /32 SSH rule.")
                    return 2
                if group_allows_ssh_from_any_ip(target_rules):
                    print("SAFE STOP: a broad SSH rule remains; no remote command was run.")
                    return 2
        elif source_allowed and broad_rules:
            print("SAFE STOP: broad SSH remains in the attached group; no remote command was run.")
            return 2
        else:
            print(f"SSH rule for Cloud Shell {source_ip}: already restricted and allowed.")

        for port in WEB_PORTS:
            public_rule = any(rule_allows(rule, port, None) for rule in all_rules)
            print(
                f"HTTP/HTTPS security-group rule for all IPv4 sources, port {port}: "
                f"{'ALLOW' if public_rule else 'NOT FOUND'}"
            )

        subnet_ids = sorted({subnet for _, subnet, _ in interface_details if subnet})
        for subnet_id in subnet_ids:
            subnet = run_yc("vpc", "subnet", "get", "--id", str(subnet_id))
            table_id = value(subnet, "route_table_id", "route_table_id")
            if not table_id:
                print(f"Subnet {subnet_id}: no custom route table attached.")
                continue
            route_table = run_yc("vpc", "route-table", "get", "--id", str(table_id))
            routes = value(route_table, "static_routes", "static_routes", default=[]) or []
            defaults = [
                route
                for route in routes
                if value(route, "destination_prefix", "destination_prefix") == "0.0.0.0/0"
            ]
            if defaults:
                for route in defaults:
                    next_hop = (
                        value(route, "gateway_id", "gateway_id")
                        or value(route, "next_hop_address", "next_hop_address")
                        or value(route, "network_id", "network_id")
                        or "target not shown"
                    )
                    print(f"Subnet {subnet_id}: default route 0.0.0.0/0 -> {next_hop}")
            else:
                print(f"Subnet {subnet_id}: custom route table has no 0.0.0.0/0 route (check egress path).")

        if vm_ip:
            print(f"Testing only the VM public IP {vm_ip} from this Cloud Shell:")
            for port in (SSH_PORT, *WEB_PORTS):
                status_text, banner = tcp_probe(vm_ip, port)
                print(f"  TCP/{port}: {status_text}")
                if banner and port == SSH_PORT:
                    print(f"  SSH banner: {banner[:100]}")
        else:
            print("TCP tests skipped: the VM public IP is missing or ambiguous.")

        dns = resolve_domain("api.altamo.store")
        print(f"api.altamo.store A record from Cloud Shell: {', '.join(dns) if dns else 'not resolved'}")
        if dns and args.expected_ip not in dns:
            print(f"NOTE: DNS does not currently include expected IP {args.expected_ip}.")

        if args.check_only:
            print("Check-only mode: no remote login or installer was started.")
            return 0
        ssh_state, _ = tcp_probe(vm_ip, SSH_PORT)
        if ssh_state not in ("CONNECTED, SSH banner received", "CONNECTED, no SSH banner"):
            print("SAFE STOP: TCP/22 is not reachable after the scoped rule check.")
            return 2

        print("Connecting with the current Yandex Cloud OS Login profile; no Ubuntu password is used.")
        return_code, stdout, stderr = run_os_login_install(args.name, vm_ip, source_cidr)
        summarize_remote_result(return_code, stdout, stderr)
        return 0 if return_code == 0 else 2
    except (RuntimeError, subprocess.TimeoutExpired, OSError) as exc:
        print(f"ERROR: {exc}")
        return 2


if __name__ == "__main__":
    sys.exit(main())
