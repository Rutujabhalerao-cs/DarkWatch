import argparse
import json

from engine.scanner import scan_fixtures


DEFAULT_KEYWORDS = [
    "Acme Corporation",
    "Project Phoenix",
    "Example Employee",
    "Demo Internal Repository",
]


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Scan local synthetic DarkWatch fixtures; no network access is used."
    )
    parser.add_argument(
        "--keyword",
        action="append",
        dest="keywords",
        help="Keyword to search for. Repeat this option to scan multiple keywords.",
    )
    args = parser.parse_args()
    findings = scan_fixtures(args.keywords or DEFAULT_KEYWORDS)
    print(json.dumps(findings, indent=2))


if __name__ == "__main__":
    main()
