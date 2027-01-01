import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
from uuid import UUID

from engine.scanner import MAX_SNIPPET_LENGTH, _make_snippet, _read_source, scan_fixtures


class ScannerTests(unittest.TestCase):
    def test_html_extraction_removes_non_readable_elements(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            fixtures = Path(temporary_directory)
            fixture = fixtures / "sample.html"
            fixture.write_text(
                "<html><body><p>Acme <b>Corporation</b></p>"
                "<script>hidden script text</script>"
                "<style>hidden style text</style>"
                "<noscript>hidden noscript text</noscript></body></html>",
                encoding="utf-8",
            )

            extracted = _read_source(fixture)

        self.assertEqual(extracted, "Acme Corporation")
        self.assertNotIn("hidden", extracted)

    def test_txt_extraction_normalizes_whitespace_without_html_parsing(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            fixture = Path(temporary_directory) / "sample.txt"
            fixture.write_text(
                "Project Phoenix\n   planning\t notes", encoding="utf-8"
            )

            extracted = _read_source(fixture)

        self.assertEqual(extracted, "Project Phoenix planning notes")

    def test_bleach_removes_markup_from_text_fixture_snippet(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            fixtures = Path(temporary_directory)
            (fixtures / "sample.txt").write_text(
                '<img src=x onerror="alert(1)"> Acme Corporation synthetic note',
                encoding="utf-8",
            )

            finding = scan_fixtures(["Acme Corporation"], fixtures)[0]

        self.assertNotIn("<", finding["snippet"])
        self.assertNotIn("onerror", finding["snippet"])
        self.assertIn("Acme Corporation", finding["snippet"])

    def test_case_insensitive_regex_escapes_metacharacters_and_deduplicates(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            fixtures = Path(temporary_directory)
            (fixtures / "sample.txt").write_text(
                "PROJECT (PHOENIX)+ appears twice: Project (Phoenix)+.",
                encoding="utf-8",
            )

            findings = scan_fixtures(
                ["Project (Phoenix)+", "project (phoenix)+"], fixtures
            )

        self.assertEqual(len(findings), 1)
        self.assertEqual(findings[0]["keyword"], "Project (Phoenix)+")
        self.assertEqual(findings[0]["severity"], "low")

    def test_all_severity_levels_are_classified_with_criticality_precedence(self):
        severity_examples = {
            "critical": "Acme Corporation confirmed compromise after exfiltration.",
            "high": "Acme Corporation is publicly accessible.",
            "medium": "Acme Corporation has an internal planning note.",
            "low": "Acme Corporation appears in a fictional greeting.",
        }
        with tempfile.TemporaryDirectory() as temporary_directory:
            fixtures = Path(temporary_directory)
            for severity, text in severity_examples.items():
                (fixtures / f"{severity}.txt").write_text(text, encoding="utf-8")

            findings = scan_fixtures(["Acme Corporation"], fixtures)

        self.assertEqual(
            {finding["source"].split(":")[-1]: finding["severity"] for finding in findings},
            {severity: severity for severity in severity_examples},
        )
        self.assertEqual(
            {finding["severity"] for finding in findings},
            {"critical", "high", "medium", "low"},
        )

    def test_finding_metadata_and_snippet_length(self):
        text = "A" * 400 + "Acme Corporation" + "B" * 400
        with tempfile.TemporaryDirectory() as temporary_directory:
            fixtures = Path(temporary_directory)
            (fixtures / "sample.txt").write_text(text, encoding="utf-8")

            finding = scan_fixtures(["Acme Corporation"], fixtures)[0]

        UUID(finding["id"])
        detected_at = datetime.fromisoformat(finding["detected_at"].replace("Z", "+00:00"))
        self.assertEqual(detected_at.tzinfo, timezone.utc)
        self.assertEqual(finding["confidence"], "high")
        self.assertEqual(finding["source"], "mock-source:sample")
        self.assertLessEqual(len(finding["snippet"]), MAX_SNIPPET_LENGTH)
        self.assertIn("Acme Corporation", finding["snippet"])

    def test_escapes_regex_metacharacters_and_deduplicates_keywords(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            fixtures = Path(temporary_directory)
            (fixtures / "sample.txt").write_text(
                "Project Phoenix v2 is a fictional sample.", encoding="utf-8"
            )

            findings = scan_fixtures(
                ["Project Phoenix v2", "project phoenix v2"], fixtures
            )

        self.assertEqual(len(findings), 1)
        self.assertEqual(findings[0]["severity"], "low")

    def test_default_fixtures_produce_expected_synthetic_matches(self):
        findings = scan_fixtures(
            [
                "Acme Corporation",
                "Project Phoenix",
                "Example Employee",
                "Demo Internal Repository",
            ]
        )

        self.assertEqual(len(findings), 6)
        self.assertEqual(
            {finding["source"] for finding in findings},
            {
                "mock-source:mock_forum_01",
                "mock-source:mock_forum_02",
                "mock-source:mock_leak_report_01",
                "mock-source:mock_marketplace_01",
                "mock-source:mock_paste_01",
            },
        )
        self.assertTrue(all(item["source"].startswith("mock-source:") for item in findings))
        self.assertTrue(all(item["confidence"] == "high" for item in findings))

    def test_rejects_overlong_keyword(self):
        with self.assertRaises(ValueError):
            scan_fixtures(["x" * 101])

    def test_missing_fixture_directory_and_read_errors_are_reported(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            fixtures = Path(temporary_directory)
            missing_directory = fixtures / "missing"
            with self.assertRaises(FileNotFoundError):
                scan_fixtures(["Acme"], missing_directory)

            (fixtures / "unreadable.txt").write_text("Acme", encoding="utf-8")
            with patch("engine.scanner._read_source", side_effect=OSError("read failed")):
                with self.assertLogs("engine.scanner", level="ERROR"):
                    with self.assertRaises(OSError):
                        scan_fixtures(["Acme"], fixtures)


if __name__ == "__main__":
    unittest.main()
