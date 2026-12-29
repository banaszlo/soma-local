"""Use only in-memory or temporary artificial reports."""

import unittest
from copy import deepcopy
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

import reports


def artificial_pdf(*pages, locked=False):
    writer = PdfWriter()
    font = DictionaryObject({NameObject("/Type"): NameObject("/Font"),
                             NameObject("/Subtype"): NameObject("/Type1"),
                             NameObject("/BaseFont"): NameObject("/Helvetica")})
    for text in pages:
        page = writer.add_blank_page(width=400, height=400)
        if text:
            page["/Resources"][NameObject("/Font")] = DictionaryObject({NameObject("/F1"): font})
            stream = DecodedStreamObject()
            stream.set_data(f"BT /F1 14 Tf 10 20 Td ({text}) Tj ET".encode("ascii"))
            page.replace_contents(stream)
    if locked:
        writer.encrypt("example")
    buf = BytesIO()
    writer.write(buf)
    return buf.getvalue()


class ExtractionTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.file = self.root / "2024-05-04_Example.txt"

    def test_formats_and_order(self):
        self.file.write_text("\ufeffZażo\u0301łć\u00a0gęślą\n jaźń.", encoding="utf-8")
        (self.root / "2022-05-04.md").write_text("First  example.", encoding="utf-8")
        (self.root / "2026-05-04.PDF").write_bytes(artificial_pdf("Third example.", "End."))
        self.assertEqual(reports.extract_reports(self.root), [
            {"id": "R001", "date": "2022-05-04", "text": "First example."},
            {"id": "R002", "date": "2024-05-04", "text": "Zażółć gęślą jaźń."},
            {"id": "R003", "date": "2026-05-04", "text": "Third example. End."},
        ])

    def test_missing_empty_permissions_and_links(self):
        for folder in (self.root, self.file):
            with self.assertRaises(ValueError):
                reports.extract_reports(folder)
        self.file.write_bytes(b"Text for permission test.")
        with patch.object(Path, "open", side_effect=PermissionError("private path")):
            with self.assertRaisesRegex(ValueError, "permissions") as err:
                reports.extract_reports(self.root)
            self.assertNotIn("private path", str(err.exception))
        (self.root / "2022-05-04.md").symlink_to(self.file)
        with self.assertRaisesRegex(ValueError, "regular"):
            reports.extract_reports(self.root)

    def test_invalid_text(self):
        for value in (b"", b"   ", b"test\x00", b"\xff", "label\u202etext".encode()):
            self.file.write_bytes(value)
            with self.assertRaises(ValueError):
                reports.extract_reports(self.root)
        self.file.write_bytes(b"Test report.")
        for limit in ("FILE_LIMIT", "TEXT_LIMIT"):
            with patch.object(reports, limit, 10):
                with self.assertRaises(ValueError):
                    reports.extract_reports(self.root)

    def test_bad_date_duplicate_and_unsupported(self):
        self.file.write_bytes(b"Example.")
        for name in ("2024-02-31.md", "2024-05-041.txt", "2024-05-04.zip", "2022-05-04.md"):
            item = self.root / name
            item.write_bytes(b"Example.")
            with self.assertRaises(ValueError):
                reports.extract_reports(self.root)
            item.unlink()

    def test_unreadable_pdf(self):
        pdf = self.file.with_suffix(".pdf")
        for raw in (b"bad", artificial_pdf("Line.", ""), artificial_pdf("Line.", locked=True)):
            pdf.write_bytes(raw)
            with self.assertRaisesRegex(ValueError, "PDF"):
                reports.extract_reports(self.root)


class EvidenceTest(unittest.TestCase):
    def setUp(self):
        self.first = "The test insert measures 10 mm."
        self.second = "The test insert measures 18 mm."
        self.change = "Larger than on 4 May 2022."
        self.records = [
            {"id": "R001", "date": "2022-05-04", "text": self.first},
            {"id": "R002", "date": "2024-05-04", "text": self.second + " " + self.change},
        ]
        self.finding = {
            "title": "Synthetic insert", "region": "Head",
            "summary": "The example reports describe 10 mm and 18 mm.",
            "change": "reported_change", "baseline": "R001", "change_quote": self.change,
            "history": [{"report": "R001", "quote": self.first},
                        {"report": "R002", "quote": self.second, "series": "S002", "slice": 25}],
        }

    def reject(self, **edits):
        with self.assertRaises(ValueError):
            reports.validate(self.records, [{**self.finding, **edits}])

    def test_change_and_alternatives(self):
        finding = deepcopy(self.finding)
        self.assertEqual(reports.validate(self.records, [finding]), [self.finding])
        del finding["baseline"], finding["change_quote"]
        for category in ("uncertain", "also_reported"):
            finding["change"] = category
            self.assertEqual(reports.validate(self.records, [finding]), [finding])
        finding["change"] = "single_report"
        with self.assertRaises(ValueError):
            reports.validate(self.records, [finding])
        finding.update(history=finding["history"][:1], summary="Described on one date.")
        self.assertEqual(reports.validate(self.records, [finding]), [finding])
        finding["change"] = "also_reported"
        with self.assertRaises(ValueError):
            reports.validate(self.records, [finding])

    def test_change_evidence(self):
        self.reject(baseline="R002")
        self.reject(change_quote=self.second)
        self.reject(change_quote="Grew since 4 May 2022.")
        self.reject(summary="It measures 100 mm.")
        self.reject(history=self.finding["history"][:1])
        self.records[1]["text"] += " Larger than on 4 May 2021."
        self.reject(change_quote="Larger than on 4 May 2021.")
        for quote in ("Larger than on 2022-05-04.", "Wzrost od 4 maja 2022.",
                      "Increased since May 4, 2022.", "Zmniejszenie od 04.05.2022.",
                      "Smaller than on 04/05/2022."):
            self.records[1]["text"] = self.second + " " + quote
            reports.validate(self.records, [{**self.finding, "change_quote": quote}])

    def test_metadata_negation_uncertainty_and_clipping(self):
        for quote in ("Previous study on 4 May 2022.", "No increase since 4 May 2022.",
                      "This may have increased since 4 May 2022.", "Bez wzrostu od 4 maja 2022.",
                      "Baseline was 4 May 2022. A larger area is shown.",
                      "Plus grand que le 2022-05-04."):
            self.records[1]["text"] = self.second + " " + quote
            self.reject(change_quote=quote)
        self.records[1]["text"] = self.second + " No increase since 4 May 2022."
        self.reject(change_quote="increase since 4 May 2022.")
        self.records[1]["text"] = self.second + " " + self.change
        self.reject(change_quote=self.change[:-1])
        a, b = self.finding["history"]
        self.reject(history=[a, {**b, "quote": self.second + " " + self.change}])

    def test_omissions_and_bad_links(self):
        a, b = self.finding["history"]
        for changes in ({"report": "R003"}, {"report": "R001"}, {"quote": "8 mm."},
                        {"quote": "nsert measures 18 mm."}, {"quote": self.first},
                        {"series": "S000"}, {"series": 2}, {"slice": True}, {"slice": 0}):
            self.reject(history=[a, {**b, **changes}])
        self.reject(history=[b, a])
        self.reject(history=[{**a, "series": "S001"}, b])
        self.reject(history=[{**a, "slice": 1}, b])
        self.records[1]["date"] = self.records[0]["date"]
        self.reject()

    def test_invalid_shapes_and_duplicate_findings(self):
        for bad in (None, [], {}, [None], [self.finding, self.finding],
                    [self.finding, {**self.finding, "title": "Other title"}]):
            with self.assertRaises(ValueError):
                reports.validate(self.records, bad)
        for changes in ({"region": "Invented"}, {"summary": " "}, {"injected": True},
                        {"title": "hi\u202e"}, {"history": []}, {"change": "new"}):
            self.reject(**changes)
        for bad in (None, [], [None], [self.records[0], self.records[0]]):
            with self.assertRaises(ValueError):
                reports.validate(bad, [self.finding])


if __name__ == "__main__":
    unittest.main()
