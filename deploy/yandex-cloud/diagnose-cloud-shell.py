#!/usr/bin/env python3
"""Read-only diagnostics for the ALTAMO VM, run from an authorized YC Cloud Shell.

This script does not create/update/delete Yandex Cloud resources, change the VM,
or attempt SSH authentication. It reads the selected VM, its subnet, attached
security groups and route table, then tests only the VM's own public IP.
"""

from __future__ import annotations

import argparse
import ipaddress
import json
import shutil
import socket
import subprocess
import sys
import urllib.request
from typing import Any


DEFAULT_INSTANCE = "altamo-api"
DEFAULT_EXPECTED_IP = "84.252.135.184"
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


def get_cloud_shell_ip() -> str | None:
    try:
        request = urllib.request.Request(
            "https://api.ipify.org",
            headers={"User-Agent": "ALTAMO-CloudShell-Diagnostics/1.0"},
        )
        with urllib.request.urlopen(request, timeout=5) as response:
            candidate = response.read(128).decode("ascii", errors="strict").strip()
        return str(ipaddress.ip_address(candidate))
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


def main() -> int:
    parser = argparse.ArgumentParser(description="Read-only Yandex Cloud VM network/SSH diagnostics.")
    parser.add_argument("--name", default=DEFAULT_INSTANCE, help="Exact VM name (default: altamo-api)")
    parser.add_argument(
        "--expected-ip",
        default=DEFAULT_EXPECTED_IP,
        help="Expected external IPv4 address (default: 84.252.135.184)",
    )
    args = parser.parse_args()

    if shutil.which("yc") is None:
        print("ERROR: yc CLI not found. Run this in the authorized Yandex Cloud Shell.")
        return 2
    if shutil.which("python3") is None:
        print("ERROR: python3 is required.")
        return 2

    print("ALTAMO Cloud Shell diagnostics (read-only)")
    print("No cloud resources, VM settings, firewall rules, or SSH credentials will be changed.")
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
            print("DIAGNOSIS: VM is not reported as RUNNING; SSH/network tests may not be meaningful.")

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

        attached_group_ids = sorted({group for _, _, groups in interface_details for group in groups})
        all_rules: list[dict[str, Any]] = []
        if not attached_group_ids:
            print("Security groups: none attached; no group rules can be evaluated.")
        for group_id in attached_group_ids:
            group = run_yc("vpc", "security-group", "get", "--id", group_id)
            group_name = value(group, "name", default=group_id)
            rules = value(group, "rules", default=[]) or []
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

        if source_ip:
            ssh_rule = any(rule_allows(rule, SSH_PORT, source_ip) for rule in all_rules)
            print(f"SSH security-group rule for this Cloud Shell IP: {'ALLOW' if ssh_rule else 'NOT FOUND'}")
            if not ssh_rule:
                print(
                    "SAFE FIX: add one ingress TCP/22 rule with source "
                    f"{source_ip}/32 to an attached group. Do not use 0.0.0.0/0."
                )
        else:
            print("SSH security-group rule match: unknown until the Cloud Shell egress IP is known.")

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

        print("")
        print("Limits: cloud APIs cannot verify the Ubuntu sshd service, OS firewall, or local account state.")
        print("No SSH login was attempted. Use the findings above to choose a narrow, manual fix.")
        return 0
    except (RuntimeError, subprocess.TimeoutExpired, OSError) as exc:
        print(f"ERROR: {exc}")
        return 2


if __name__ == "__main__":
    sys.exit(main())
