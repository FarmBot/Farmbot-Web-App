#!/usr/bin/env python3
"""Check version pins outside frontend packages and Ruby gems.

Usage: python3 scripts/check_other_versions.py [--list]
Checks installed Bun, Docker images, .ruby-version, and GitHub Actions
against stable numeric upstream tags, preserving each pin's precision and
Docker variant suffix. Official Docker images use maintained official-image
manifests; other Docker Hub images use the tags API.
Floating/local images and local actions are skipped. Other unpinned tools,
OS packages, npm packages, and gems are out of scope. Bun is checked on PATH
in the environment running this script.
Exit codes: 0 = current/listed, 1 = updates available, 2 = check failed.
Normal output shows only available upgrades; lookup
errors are still reported. Use --list to inspect configured pins offline.
Requires Python's standard library and Git. No files are changed.
"""

import argparse
from dataclasses import dataclass
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen


PROJECT_ROOT = Path(__file__).resolve().parent.parent
VERSION = re.compile(r"v?(\d+(?:\.\d+)*)(-[a-z][a-z0-9.-]*)?")
ACTION = re.compile(
    r"^\s*(?:-\s*)?uses:\s*['\"]?([\w.-]+/[\w./-]+)@([^\s'\"#]+)")
IMAGE = re.compile(
    r"^\s*(?:FROM\s+(?:--platform=\S+\s+)?|image:\s*['\"]?)([^\s'\"#]+)", re.I)


class CheckError(ValueError):
    """A controlled diagnostic that is safe to display."""


@dataclass(frozen=True)
class Pin:
    kind: str
    name: str
    current: str
    location: str


def read_source(root, path):
    # Do not follow source symlinks outside the project.
    path.resolve().relative_to(root.resolve())
    return path.read_text(encoding="utf-8")


def discover(root):
    pins = []
    paths = [root / "docker-compose.yml"]
    paths.extend(sorted((root / "docker_configs").glob("*.Dockerfile")))
    for path in paths:
        for line, text in enumerate(read_source(root, path).splitlines(), 1):
            match = IMAGE.match(text)
            if not match:
                continue
            image = match[1]
            if "@" in image or ":" not in image.rsplit("/", 1)[-1]:
                continue
            name, tag = image.rsplit(":", 1)
            if VERSION.fullmatch(tag):
                pins.append(Pin("docker", name, tag,
                                f"{path.relative_to(root)}:{line}"))
    ruby_path = root / ".ruby-version"
    ruby = read_source(root, ruby_path).strip()
    if not VERSION.fullmatch(ruby):
        raise CheckError("Unsupported .ruby-version")
    pins.append(Pin("docker", "ruby", ruby, ".ruby-version:1"))
    paths = sorted((root / ".github/workflows").glob("*.y*ml"))
    paths.extend(sorted((root / ".github/actions").glob("*/action.y*ml")))
    for path in paths:
        for line, text in enumerate(read_source(root, path).splitlines(), 1):
            match = ACTION.match(text)
            if match:
                # Subpath actions (cache/restore, cache/save) share repo tags.
                repository = "/".join(match[1].split("/")[:2])
                pins.append(Pin("github", repository, match[2],
                                f"{path.relative_to(root)}:{line}"))
    return pins


def fetch_text(url):
    request = Request(url, headers={
        "Accept": "application/json",
        "User-Agent": "farmbot-version-check",
    })
    with urlopen(request, timeout=20) as response:
        return response.read().decode("utf-8")


def fetch_json(url):
    return json.loads(fetch_text(url))


def error_summary(error):
    # Never expose response bodies, headers, URLs, or arbitrary exception text.
    if isinstance(error, HTTPError):
        return f"upstream HTTP {error.code}"
    if isinstance(error, TimeoutError):
        return "upstream request timed out"
    if isinstance(error, URLError):
        return "network connection failed"
    if isinstance(error, CheckError):
        return str(error)
    return "upstream lookup failed or returned an invalid response"


def get_tags(kind, name):
    if kind == "github":
        # Public Git tag listing avoids the unauthenticated REST API quota.
        try:
            result = subprocess.run(
                ["git", "-c", "credential.helper=", "-c", "core.askPass=",
                 "ls-remote", "--tags", "--refs",
                 f"https://github.com/{quote(name, safe='/')}.git"],
                stdin=subprocess.DEVNULL, capture_output=True, text=True,
                check=True, timeout=30,
                env={**os.environ, "GIT_TERMINAL_PROMPT": "0"},
            )
        except FileNotFoundError:
            raise CheckError(
                "Git is required to check upstream tags") from None
        except subprocess.TimeoutExpired:
            raise CheckError("GitHub tag lookup timed out") from None
        except subprocess.CalledProcessError:
            raise CheckError("GitHub tag lookup failed") from None
        tags = []
        for line in result.stdout.splitlines():
            fields = line.split()
            if len(fields) == 2 and fields[1].startswith("refs/tags/"):
                tags.append(fields[1].removeprefix("refs/tags/"))
        return tags
    # Docker Hub only; do not send private registry names to another service.
    if "." in name.split("/")[0] or ":" in name:
        raise CheckError("Only Docker Hub images are supported")

    if "/" not in name or name.startswith("library/"):
        # Docker Hub's large official-image histories can fail during pagination.
        # The official-images manifests list currently maintained published tags.
        image = name.removeprefix("library/")
        manifest = fetch_text(
            "https://raw.githubusercontent.com/docker-library/"
            "official-images/master/library/" + quote(image, safe=""))
        tags = []
        for line in manifest.splitlines():
            if line.startswith("Tags:"):
                tags.extend(tag.strip() for tag in line[5:].split(","))
        if not tags:
            raise CheckError("Official image manifest contains no tags")
        return tags
    url = (f"https://hub.docker.com/v2/repositories/{quote(name, safe='/')}/tags?"
           + urlencode({"page_size": 100}))
    tags = []
    while url:
        data = fetch_json(url)
        tags.extend(item["name"] for item in data["results"])
        url = data.get("next")
        if url and not url.startswith("https://hub.docker.com/v2/repositories/"):
            raise CheckError("Unexpected Docker Hub pagination URL")
    return tags


def latest_tag(current, tags):
    match = VERSION.fullmatch(current)
    if not match:
        raise CheckError("Non-numeric pin; check branch or SHA manually")
    numbers = tuple(map(int, match[1].split(".")))
    suffix = match[2]
    # Variant suffixes are allowed; prereleases are never stable candidates.
    if suffix and re.search(r"(?:^|-)(?:alpha|beta|rc|preview|dev)\d*", suffix):
        raise CheckError("Prerelease pin; check manually")
    candidates = []
    for tag in tags:
        candidate = VERSION.fullmatch(tag)
        if not candidate or candidate[2] != suffix:
            continue
        if tag.startswith("v") != current.startswith("v"):
            continue
        version = tuple(map(int, candidate[1].split(".")))
        if len(version) == len(numbers):
            candidates.append((version, tag))
    if not candidates:
        raise CheckError("No stable tags match pin precision and variant")
    version, tag = max(candidates)
    if version > numbers:
        return tag
    return current


def check_bun(list_only=False):
    """Return (upgrade available, check failed) for Bun on this process's PATH."""
    try:
        try:
            result = subprocess.run(
                ["bun", "--version"], stdin=subprocess.DEVNULL,
                capture_output=True, text=True, check=True, timeout=10,
            )
        except FileNotFoundError:
            raise CheckError("Bun is not installed on PATH") from None
        except subprocess.TimeoutExpired:
            raise CheckError("Installed Bun version check timed out") from None
        except subprocess.CalledProcessError:
            raise CheckError("Could not read installed Bun version") from None
        current = result.stdout.strip()
        if not re.fullmatch(r"\d+\.\d+\.\d+", current):
            raise CheckError(
                "Installed Bun did not report a stable numeric version")
        if list_only:
            print(f"bun    bun@{current}  installed (PATH)")
            return False, False
        tags = [
            tag.removeprefix("bun-v")
            for tag in get_tags("github", "oven-sh/bun")
            if re.fullmatch(r"bun-v\d+\.\d+\.\d+", tag)
        ]
        latest = latest_tag(current, tags)
        if latest != current:
            print(f"UPDATE  bun: {current} -> {latest}  installed (PATH)")
            return True, False
        return False, False
    except Exception as error:
        print(f"ERROR   bun  installed (PATH) ({error_summary(error)})")
        return False, True


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--list", action="store_true",
                        help="List configured pins without network requests")
    args = parser.parse_args(argv)
    if not args.list:
        print("Checking versions...", flush=True)
    try:
        pins = discover(PROJECT_ROOT)
    except (OSError, ValueError):
        print("ERROR: Could not read version sources.", file=sys.stderr)
        return 2
    outdated, errors = check_bun(list_only=args.list)
    if args.list:
        for pin in pins:
            print(f"{pin.kind:6} {pin.name}@{pin.current}  {pin.location}")
        if errors:
            return 2
        return 0
    cache = {}
    for pin in pins:
        key = (pin.kind, pin.name)
        try:
            if key not in cache:
                try:
                    cache[key] = get_tags(*key)
                except Exception as error:
                    # Keep failures cached, and never print response bodies,
                    # headers, or exception messages that could contain secrets.
                    cache[key] = error
            if isinstance(cache[key], Exception):
                raise cache[key]
            latest = latest_tag(pin.current, cache[key])
            if latest == pin.current:
                continue
            outdated = True
            print(f"UPDATE  {pin.name}: {pin.current} -> {latest}"
                  f"  {pin.location}")
        except Exception as error:
            errors = True
            print(f"ERROR   {pin.name}@{pin.current}  {pin.location}"
                  f" ({error_summary(error)})")
    if errors:
        return 2
    if not outdated:
        print("Up to date.")
    return int(outdated)


if __name__ == "__main__":
    sys.exit(main())
