#!/usr/bin/env python3
"""Validate the Maven module boundaries of app/backend.

This is a dependency-free companion to the module map in app/backend/README.md.
It fails when a module declares a dependency outside the allowed graph, or when
its production Java sources import a package owned by a module it does not
depend on. CI runs it before the Maven build.
"""
from __future__ import annotations

import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "app" / "backend"

# Direct internal dependencies allowed for each module. Keep this graph acyclic
# and in sync with app/backend/README.md and docs/技术设计分析.md.
ALLOWED_DEPS = {
    "common": set(),
    "attachment": {"common"},
    "auth": {"common", "attachment"},
    "event": {"common", "attachment"},
    "todo": {"common", "attachment"},
    "org": {"common", "attachment", "event"},
    "platform": {"common", "auth"},
    "admin": {"common", "auth", "platform"},
    "server": {"common", "attachment", "auth", "event", "todo", "org", "platform", "admin"},
}
ARTIFACTS = {
    "common": "chronoflow-common",
    "attachment": "chronoflow-attachment",
    "auth": "chronoflow-auth",
    "event": "chronoflow-event",
    "todo": "chronoflow-todo",
    "org": "chronoflow-org",
    "platform": "chronoflow-platform",
    "admin": "chronoflow-admin",
    "server": "chronoflow-business",
}
ARTIFACT_TO_MODULE = {artifact: module for module, artifact in ARTIFACTS.items()}
# Top-level Java package below com.chronocloud.chronoflow -> owning module.
PACKAGE_OWNER = {
    "common": "common",
    "attachment": "attachment",
    "auth": "auth",
    "event": "event",
    "todo": "todo",
    "org": "org",
    "platform": "platform",
    "admin": "admin",
    "config": "server",
    "web": "server",
}
IMPORT_RE = re.compile(r"^import\s+(?:static\s+)?com\.chronocloud\.chronoflow\.([a-z]+)\.")


def local_name(element: ET.Element) -> str:
    return element.tag.rsplit("}", 1)[-1]


def children(element: ET.Element, name: str):
    return [child for child in element if local_name(child) == name]


def parse_pom(module: str) -> tuple[str, set[str]]:
    pom = BACKEND / module / "pom.xml"
    if not pom.is_file():
        raise ValueError(f"{module}: missing pom.xml")
    root = ET.parse(pom).getroot()
    artifact = next((child.text for child in children(root, "artifactId") if child.text), None)
    internal: set[str] = set()
    for deps in children(root, "dependencies"):
        for dep in children(deps, "dependency"):
            aid = next((c.text for c in children(dep, "artifactId") if c.text), "")
            if aid.startswith("chronoflow-"):
                owner = ARTIFACT_TO_MODULE.get(aid)
                if owner is None:
                    raise ValueError(f"{module}: unknown internal dependency {aid}")
                internal.add(owner)
    return artifact, internal


def main() -> int:
    errors: list[str] = []

    parent = ET.parse(BACKEND / "pom.xml").getroot()
    modules = [c.text for c in parent.findall("./{*}modules/{*}module")]
    if set(modules) != set(ALLOWED_DEPS):
        errors.append(
            "app/backend/pom.xml modules differ from the boundary map: "
            f"{sorted(modules)} vs {sorted(ALLOWED_DEPS)}"
        )

    for module, allowed in ALLOWED_DEPS.items():
        try:
            artifact, declared = parse_pom(module)
        except ValueError as exc:
            errors.append(str(exc))
            continue
        if artifact != ARTIFACTS[module]:
            errors.append(f"{module}: artifactId is {artifact}, expected {ARTIFACTS[module]}")
        extra = declared - allowed
        if extra:
            errors.append(
                f"{module}: disallowed internal dependencies {sorted(extra)}; update the module map and checker only with an approved architecture change"
            )
        if not (BACKEND / module / "README.md").is_file():
            errors.append(f"{module}: missing module README.md")

        src = BACKEND / module / "src" / "main" / "java"
        for java_file in sorted(src.rglob("*.java")) if src.is_dir() else []:
            for number, line in enumerate(java_file.read_text(encoding="utf-8").splitlines(), 1):
                match = IMPORT_RE.match(line)
                if not match:
                    continue
                package = match.group(1)
                owner = PACKAGE_OWNER.get(package)
                relative = java_file.relative_to(BACKEND)
                if owner is None:
                    errors.append(f"{relative}:{number}: package {package} is not in the module ownership map")
                elif owner != module and owner not in declared:
                    errors.append(
                        f"{relative}:{number}: imports {owner} package but {module} does not declare chronoflow-{owner}"
                    )

    if errors:
        print("Backend module boundary check failed:", file=sys.stderr)
        for error in errors:
            print(f"  - {error}", file=sys.stderr)
        return 1
    print(f"Backend module boundaries OK: {', '.join(ALLOWED_DEPS)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
