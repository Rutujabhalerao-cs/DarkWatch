import logging
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Iterable, List, Optional

import bleach
from bs4 import BeautifulSoup


logger = logging.getLogger(__name__)
SUPPORTED_SUFFIXES = {".html", ".txt"}
SEVERITY_TERMS = {
    "critical": re.compile(
        r"\b(?:critical|active breach|confirmed compromise|exfiltration)\b",
        re.IGNORECASE,
    ),
    "high": re.compile(
        r"\b(?:exposed|leak|publicly accessible|credential dump)\b",
        re.IGNORECASE,
    ),
    "medium": re.compile(
        r"\b(?:internal|repository|planning|staging)\b",
        re.IGNORECASE,
    ),
}
MAX_KEYWORD_LENGTH = 100
MAX_SNIPPET_LENGTH = 240


def _read_source(path: Path) -> str:
    """Extract normalized readable text from one supported local fixture."""
    content = path.read_text(encoding="utf-8", errors="replace")
    if path.suffix.lower() == ".html":
        soup = BeautifulSoup(content, "html.parser")
        for element in soup(["script", "style", "noscript"]):
            element.decompose()
        content = soup.get_text(" ", strip=True)
    return " ".join(content.split())


def _make_snippet(text: str, start: int, end: int) -> str:
    """Return sanitized match context no longer than MAX_SNIPPET_LENGTH."""
    match_length = end - start
    if match_length < 0 or start < 0 or end > len(text):
        raise ValueError("Snippet match bounds are invalid.")
    if match_length > MAX_SNIPPET_LENGTH:
        raise ValueError("Matched text is longer than the maximum snippet length.")

    left_ellipsis = 3 if start > 0 else 0
    right_ellipsis = 3 if end < len(text) else 0
    context_budget = max(
        0, MAX_SNIPPET_LENGTH - match_length - left_ellipsis - right_ellipsis
    )
    left_context = min(start, context_budget // 2)
    right_context = min(len(text) - end, context_budget - left_context)

    remaining = context_budget - left_context - right_context
    extra_left = min(start - left_context, remaining)
    left_context += extra_left
    remaining -= extra_left
    right_context += min(len(text) - end - right_context, remaining)

    left = start - left_context
    right = end + right_context
    snippet = text[left:right]
    if left:
        snippet = "..." + snippet
    if right < len(text):
        snippet += "..."
    sanitized = bleach.clean(
        snippet,
        tags=[],
        attributes={},
        protocols=[],
        strip=True,
    )
    return sanitized[:MAX_SNIPPET_LENGTH]


def _severity(text: str) -> str:
    for severity in ("critical", "high", "medium"):
        if SEVERITY_TERMS[severity].search(text):
            return severity
    return "low"


def scan_fixtures(
    keywords: Iterable[str], fixtures_dir: Optional[Path] = None
) -> List[Dict[str, str]]:
    """Scan only local HTML/text fixtures and return one finding per source/keyword."""
    if isinstance(keywords, str):
        keywords = [keywords]

    normalized_keywords = []
    seen_keywords = set()
    for keyword in keywords:
        if not isinstance(keyword, str):
            raise ValueError("Keywords must be text.")
        keyword = keyword.strip()
        if not keyword:
            continue
        if len(keyword) > MAX_KEYWORD_LENGTH:
            raise ValueError("Keywords must be 100 characters or fewer.")
        folded = keyword.casefold()
        if folded not in seen_keywords:
            seen_keywords.add(folded)
            normalized_keywords.append(keyword)

    if fixtures_dir is None:
        fixtures_dir = Path(__file__).resolve().parents[1] / "fixtures"
    else:
        fixtures_dir = Path(fixtures_dir)
    if not fixtures_dir.is_dir():
        logger.error("Local scanner fixture directory does not exist: %s", fixtures_dir)
        raise FileNotFoundError("The local scanner fixtures directory does not exist.")

    findings = []
    seen_findings = set()
    try:
        source_paths = [
            path
            for path in sorted(fixtures_dir.iterdir())
            if path.is_file() and path.suffix.lower() in SUPPORTED_SUFFIXES
        ]
    except OSError:
        logger.exception("Unable to enumerate local scanner fixtures.")
        raise

    if not source_paths:
        logger.warning("No supported local fixtures found in %s", fixtures_dir)

    compiled_keywords = [
        (keyword, re.compile(re.escape(keyword), flags=re.IGNORECASE))
        for keyword in normalized_keywords
    ]
    logger.info(
        "Scanning %d local fixtures for %d unique keywords.",
        len(source_paths),
        len(compiled_keywords),
    )

    for path in source_paths:
        try:
            text = _read_source(path)
        except OSError:
            logger.exception("Unable to read local fixture %s", path.name)
            raise

        severity = _severity(text)
        source_name = "mock-source:" + path.stem
        for keyword, pattern in compiled_keywords:
            match = pattern.search(text)
            finding_key = (source_name, keyword.casefold())
            if match is None or finding_key in seen_findings:
                continue
            seen_findings.add(finding_key)
            findings.append(
                {
                    "id": str(uuid.uuid4()),
                    "keyword": keyword,
                    "source": source_name,
                    "detected_at": datetime.now(timezone.utc)
                    .isoformat()
                    .replace("+00:00", "Z"),
                    "severity": severity,
                    "confidence": "high",
                    "snippet": _make_snippet(
                        text,
                        match.start(),
                        match.end(),
                    ),
                }
            )

    logger.info("Local fixture scan completed with %d findings.", len(findings))
    return findings
