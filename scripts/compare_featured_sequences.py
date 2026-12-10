#!/usr/bin/env python3
"""Compare published Featured Sequences with the seeder fixtures.

Requires farmbot (the farmbot-py package) and PyYAML:
    python3 -m pip install farmbot PyYAML
Run:
    python3 scripts/compare_featured_sequences.py --diff

Prompts for account email and password.
--server defaults to https://my.farm.bot.
Only authentication and GET requests are made.
Compares name, description, color, args, and body.
Use --refresh to fetch and replace cached data.
Exit codes: 0 = all match, 1 = differences/missing names, 2 = input/API error.
"""

import argparse
from datetime import datetime, timezone
import difflib
from getpass import getpass
import hashlib
import json
from pathlib import Path
import re
import sys
import textwrap


FIXTURES = (Path(__file__).resolve().parent.parent
            / "app/mutations/devices/seeders/sequence_fixtures.yml")
CACHE_DIR = Path(__file__).resolve().parent / ".cache/featured_sequences"


def cache_path(server):
    return CACHE_DIR / (hashlib.sha256(server.encode()).hexdigest() + ".json")


def load_cached_versions(path, server):
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if data["server"] != server or not isinstance(data["versions"], list):
            raise ValueError("Invalid cache")
        versions = []
        for version_id, version in data["versions"]:
            if type(version_id) is not int or version_id <= 0:
                raise ValueError("Invalid cached version ID")
            versions.append((version_id, comparable(version)))
    except (ValueError, KeyError, TypeError):
        raise ValueError(
            "Invalid sequence cache; run with --refresh to replace it") from None
    print(
        f"Using cache from {data.get('fetched_at', 'unknown time')}: {path}", flush=True)
    return versions


def save_cached_versions(path, server, versions):
    path.parent.mkdir(parents=True, exist_ok=True)
    data = {"server": server, "fetched_at": datetime.now(timezone.utc).isoformat(),
            "versions": versions}
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(f"Cached {len(versions)} featured sequences: {path}", flush=True)


def normalize(value, fixture=False):
    """Decode Ruby symbol keys without changing string values or list order."""
    if isinstance(value, list):
        return [normalize(item, fixture) for item in value]
    if not isinstance(value, dict):
        return value
    result = {}
    for key, item in value.items():
        if not isinstance(key, str):
            raise ValueError("Expected string keys in sequence data")
        if fixture:
            key = key.removeprefix(":")
        result[key] = normalize(item, fixture)
    if "kind" in result:
        if result.get("body") == []:
            del result["body"]
        comment = result.get("comment")
        if comment is None or (isinstance(comment, str) and not comment.strip()):
            result.pop("comment", None)
        if fixture and result["kind"] == "lua":
            args = result.get("args", {})
            lua = args.get("lua")
            if isinstance(lua, str):
                args["lua"] = re.sub(
                    r"^ +",
                    lambda match: ("  " * (len(match[0]) // 4)
                                   + " " * (len(match[0]) % 4)),
                    textwrap.dedent(lua), flags=re.MULTILINE,
                )
    return result


def comparable(sequence):
    if not isinstance(sequence, dict):
        raise ValueError("Expected a sequence object")
    for key in ("name", "color", "args"):
        if key not in sequence:
            raise ValueError(f"Sequence is missing {key}")
    if not isinstance(sequence["name"], str) or not sequence["name"].strip():
        raise ValueError("Sequence name must be a nonempty string")
    if not isinstance(sequence["args"], dict):
        raise ValueError("Sequence args must be an object")
    if not isinstance(sequence.get("body", []), list):
        raise ValueError("Sequence body must be a list")
    args = {key: value for key,
            value in sequence["args"].items() if key != "version"}
    return {"name": sequence["name"], "color": sequence["color"],
            "description": sequence.get("description") or "",
            "args": args, "body": sequence.get("body", [])}


def load_fixtures(path):
    import yaml

    try:
        fixtures = normalize(yaml.safe_load(
            path.read_text(encoding="utf-8")), True)
    except yaml.YAMLError:
        raise ValueError("Invalid fixture YAML") from None
    if not isinstance(fixtures, dict) or not fixtures:
        raise ValueError("Expected a nonempty fixture mapping")
    return {key: comparable(value) for key, value in fixtures.items()}


def fetch_featured(client):
    print("Fetching featured sequence list...", flush=True)
    featured = client.api_get("featured_sequences")
    if isinstance(featured, str):
        raise ValueError(featured)
    if not isinstance(featured, list):
        raise ValueError(
            "Expected the featured sequences API to return a list")
    versions = []
    for index, item in enumerate(featured, 1):
        if (not isinstance(item, dict) or type(item.get("id")) is not int
                or item["id"] <= 0):
            raise ValueError("Featured sequence is missing a valid version ID")
        print(f"Fetching published sequence {index}/{len(featured)} "
              f"(version {item['id']})...", flush=True)
        version = client.api_get("sequence_versions", item["id"])
        if isinstance(version, str):
            raise ValueError(version)
        data = comparable(normalize(version))
        if "description" not in version and "description" in item:
            data["description"] = item["description"]
        versions.append((item["id"], data))
    return versions


def normalize_for_comparison(value):
    if isinstance(value, str):
        return "\n".join(line.rstrip(" \t\r") for line in value.split("\n")).rstrip("\n")
    if isinstance(value, list):
        return [normalize_for_comparison(item) for item in value]
    if isinstance(value, dict):
        result = {key: normalize_for_comparison(
            item) for key, item in value.items()}
        if result.get("kind") == "lua":
            args = result.get("args", {})
            if isinstance(args.get("lua"), str):
                args["lua"] = "\n".join(
                    line.lstrip(" \t") for line in args["lua"].split("\n"))
        return result
    return value


def separate_lua(sequence):
    """Keep Lua sources by node path and replace them in the structural diff."""
    sources = {}

    def visit(value, path):
        if isinstance(value, list):
            return [visit(item, f"{path}[{index}]") for index, item in enumerate(value)]
        if not isinstance(value, dict):
            return value
        result = {key: visit(item, f"{path}.{key}")
                  for key, item in value.items()}
        if value.get("kind") == "lua":
            lua = value.get("args", {}).get("lua")
            if isinstance(lua, str):
                sources[f"{path}.args.lua"] = lua
                result["args"]["lua"] = "<Lua source compared below>"
        return result

    return visit(sequence, "sequence"), sources


def sequence_diff(local, remote, fixture_key, version_id):
    local_data, local_lua = separate_lua(local)
    remote_data, remote_lua = separate_lua(remote)
    local_description = local_data.pop("description", "") or ""
    remote_description = remote_data.pop("description", "") or ""
    yield from difflib.unified_diff(
        json.dumps(local_data, indent=2, sort_keys=True).splitlines(),
        json.dumps(remote_data, indent=2, sort_keys=True).splitlines(),
        fromfile=f"fixture/{fixture_key}", tofile=f"featured/{version_id}", lineterm="",
    )
    yield from difflib.unified_diff(
        local_description.splitlines(), remote_description.splitlines(),
        fromfile=f"fixture/{fixture_key}/description",
        tofile=f"featured/{version_id}/description", lineterm="",
    )
    for path in sorted(local_lua.keys() | remote_lua.keys()):
        yield from difflib.unified_diff(
            local_lua.get(path, "").splitlines(
            ), remote_lua.get(path, "").splitlines(),
            fromfile=f"fixture/{fixture_key}/{path}",
            tofile=f"featured/{version_id}/{path}", lineterm="",
        )


def compare(fixtures, versions, show_diff=False, output=None, color=None):
    if output is None:
        output = sys.stdout
    if color is None:
        color = output.isatty()

    def status_label(status):
        if color:
            return f"\033[1;33m{status}\033[0m"
        return status

    fixtures = normalize_for_comparison(fixtures)
    counts = {"MATCH": 0, "DIFFERENT": 0, "NO_FIXTURE": 0, "NOT_FEATURED": 0}
    featured_names = set()
    for version_id, version in versions:
        version = normalize_for_comparison(comparable(version))
        name = version["name"]
        featured_names.add(name.casefold())
        candidates = {key: value for key, value in fixtures.items()
                      if value["name"].casefold() == name.casefold()}
        matches = [key for key, value in candidates.items() if value ==
                   version]
        if matches:
            status = "MATCH"
            detail = ", ".join(matches)
        elif candidates:
            status = "DIFFERENT"
            detail = ", ".join(candidates)
        else:
            status = "NO_FIXTURE"
            detail = "no fixture with this name"
        counts[status] += 1
        print(
            f"{status_label(status)}: {name} (version {version_id}) [{detail}]", file=output)
        if show_diff and status == "DIFFERENT":
            for key, value in candidates.items():
                for line in sequence_diff(value, version, key, version_id):
                    shade = ""
                    if color:
                        if line.startswith("+"):
                            shade = "\033[32m"
                        elif line.startswith("-"):
                            shade = "\033[31m"
                        elif line.startswith("@@"):
                            shade = "\033[36m"
                    if shade:
                        line = f"{shade}{line}\033[0m"
                    print(line, file=output)
    for key, value in fixtures.items():
        if value["name"].casefold() not in featured_names:
            counts["NOT_FEATURED"] += 1
            print(f"{status_label('NOT_FEATURED')}: {key} ({value['name']})",
                  file=output)
    print(", ".join(f"{count} {status}" for status, count in counts.items()),
          file=output)
    return int(any(count for status, count in counts.items() if status != "MATCH"))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--server", default="https://my.farm.bot")
    parser.add_argument("--email", help="Account email (prompted if omitted)")
    parser.add_argument("--fixtures", type=Path, default=FIXTURES)
    parser.add_argument("--diff", action="store_true",
                        help="Show unified JSON diffs")
    parser.add_argument("--refresh", action="store_true",
                        help="Replace cached API data")
    args = parser.parse_args(argv)
    server = args.server.rstrip("/")
    stage = "Reading account credentials"
    try:
        fixtures = load_fixtures(args.fixtures)
    except ImportError:
        print("Requires farmbot and PyYAML: python3 -m pip install farmbot PyYAML",
              file=sys.stderr)
        return 2
    except (OSError, ValueError):
        print("Unable to load sequence fixtures; check the path and YAML data.",
              file=sys.stderr)
        return 2
    try:
        path = cache_path(server)
        versions = None
        if not args.refresh:
            versions = load_cached_versions(path, server)
        if versions is not None:
            return compare(fixtures, versions, args.diff)
        from farmbot import Farmbot

        email = args.email or input("FarmBot account email: ")
        password = getpass("FarmBot account password: ")
        stage = "Initializing farmbot-py"
        client = Farmbot()
        client.set_verbosity(1)
        client.set_timeout(30, "all")
        stage = "Authentication (POST /api/tokens)"
        print(f"Authenticating with {server}...", flush=True)
        token = client.get_token(email, password, server)
        if not isinstance(token, dict) or "token" not in token:
            raise ValueError(token)
        stage = "Fetching featured sequences"
        versions = fetch_featured(client)
        stage = "Saving sequence cache"
        save_cached_versions(path, server, versions)
    except ImportError:
        print("Requires farmbot: python3 -m pip install farmbot", file=sys.stderr)
        return 2
    except (EOFError, KeyboardInterrupt):
        print("Cancelled.", file=sys.stderr)
        return 2
    except ValueError as error:
        print(str(error), file=sys.stderr)
        return 2
    except OSError:
        print("Unable to read or write the sequence cache; check file permissions.",
              file=sys.stderr)
        return 2
    except Exception as error:
        print(f"{stage} failed ({type(error).__name__}; details withheld).",
              file=sys.stderr)
        return 2
    return compare(fixtures, versions, args.diff)


if __name__ == "__main__":
    sys.exit(main())
