"""Local report extraction and structural checks for a private assistant draft.

Quotes and dates can be checked mechanically. Their meaning, whether two
references concern the same finding and any proposed image link need review.
"""

import logging
import re
import unicodedata
import warnings
from datetime import date
from io import BytesIO

from pypdf import PdfReader


REGIONS = {
    "Head", "Neck", "Right shoulder", "Left shoulder", "Chest", "Upper back",
    "Abdomen", "Lower back", "Pelvis", "Right arm", "Left arm", "Right thigh",
    "Left thigh", "Right knee", "Left knee", "Right foot", "Left foot", "Other",
}
FILE_LIMIT = 16 * 1024**2
TEXT_LIMIT = 1_000_000
MONTHS = "January February March April May June July August September October November December".split()
MONTHS_PL = "stycznia lutego marca kwietnia maja czerwca lipca sierpnia września października listopada grudnia".split()
# Conservative English / Polish screening, not an interpretation of the text.
# With other wording use also_reported or uncertain and retain the original quotes.
CHANGE = re.compile(
    r"\b(?:increase[ds]?|decrease[ds]?|larger|smaller|enlarged|grew|grown|reduced|"
    r"reduction|regressed|regression|progressed|progression|resolved|"
    r"wzrost\w*|wzro[sś]\w*|zmniejsz\w*|zwiększ\w*|powiększ\w*|zmalał\w*|"
    r"większ\w*|mniejsz\w*|regresj\w*|progresj\w*|ustąpi\w*)\b", re.I)
CAUTION = re.compile(
    r"\b(?:no|nor|not|never|without|unchanged|stable|unclear|uncertain|possible|"
    r"possibly|may|might|could|unlikely|equivocal|questionable|suspect\w*|"
    r"nie|bez|brak\w*|stabiln\w*|moż\w*|niepewn\w*|podejrze\w*|wątpliw\w*)\b|\?",
    re.I)


def _date(value):
    if isinstance(value, str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        try:
            return date.fromisoformat(value)
        except ValueError:
            pass
    raise ValueError("Each report needs a valid YYYY-MM-DD exam date.")


def _pdf(data):
    # A parser warning may include source text. Keep it out of the console.
    level = logging.root.manager.disable
    try:
        logging.disable(logging.CRITICAL)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            pdf = PdfReader(BytesIO(data), strict=True)
            if pdf.is_encrypted:
                raise ValueError
            if not 1 <= len(pdf.pages) <= 50:
                raise ValueError
            pages = [page.extract_text() for page in pdf.pages]
    except Exception:
        raise ValueError("Cannot read PDF. Use an unencrypted report of 1–50 pages or UTF-8 text.") from None
    finally:
        logging.disable(level)
    if not all(page and page.strip() for page in pages):
        raise ValueError("A PDF page has no text. For scanned PDFs supply verified UTF-8 text.")
    return "\n".join(pages)


def _read(path):
    if path.is_symlink() or not path.is_file() or path.suffix.lower() not in {".txt", ".md", ".pdf"}:
        raise ValueError("Use only regular TXT, MD or text PDF files directly inside the reports folder.")
    with path.open("rb") as file:
        raw = file.read(FILE_LIMIT + 1)
    if not raw or len(raw) > FILE_LIMIT:
        raise ValueError("Reports must be nonempty and at most 16 MiB each.")
    if path.suffix.lower() == ".pdf":
        source = _pdf(raw)
    else:
        try:
            source = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise ValueError("Save text reports in UTF-8.") from None
    text = " ".join(unicodedata.normalize("NFC", source).split())
    if not text or not text.isprintable() or "\ufffd" in text:
        raise ValueError("Check for empty reports, hidden characters or unreadable PDF text.")
    return text


def extract_reports(folder):
    """Assign local report IDs without copying source names or PDF metadata."""
    reports = []
    seen = set()
    total = 0
    try:
        if folder.is_symlink() or not folder.is_dir():
            raise ValueError("Choose an existing reports folder, not a link.")
        files = sorted(p for p in folder.iterdir() if p.name not in {".DS_Store", "Thumbs.db"})
        if not 1 <= len(files) <= 100:
            raise ValueError("Supply 1–100 dated reports.")
        for i, path in enumerate(files, 1):
            exam = _date(path.name[:10]).isoformat()
            if path.name[10:11].isdigit():
                raise ValueError("Start each report filename with a YYYY-MM-DD exam date.")
            text = _read(path)
            total += len(text)
            if total > TEXT_LIMIT:
                raise ValueError("The combined reports exceed one million characters.")
            if text in seen:
                raise ValueError("Duplicate report text. Check the original exams before continuing.")
            seen.add(text)
            reports.append({"id": f"R{i:03}", "date": exam, "text": text})
    except OSError:
        raise ValueError("Cannot read the reports folder or a report. Check permissions.") from None
    return reports


def _string(value, maximum):
    if (not isinstance(value, str) or not 1 <= len(value) <= maximum
            or not value.isprintable() or value != value.strip() or "\ufffd" in value):
        raise ValueError("Expected bounded, nonempty plain text without surrounding whitespace.")
    return value


def _quote(text, quote):
    _string(quote, 1200)
    if len(quote) < 8 or not re.search(r"(?<!\w)" + re.escape(quote) + r"(?!\w)", text):
        raise ValueError("Copy 8–1,200 characters exactly from the cited report, including whole words.")


def _check_change(text, excerpt, prior):
    """Require one intact comparison sentence. Never drop a leading negation."""
    _quote(text, excerpt)
    if not re.search(r"(?:^|(?<=[.!?]) )" + re.escape(excerpt) + r"(?:(?<=[.!?]) |$)", text):
        raise ValueError("Copy the full comparison sentence, including punctuation.")
    y, m, d = prior.year, prior.month, prior.day
    month = MONTHS[m-1]
    names = f"{month}|{month[:3]}|{MONTHS_PL[m-1]}"
    pattern = (rf"(?<!\d)(?:{y}[-.]0?{m}[-.]0?{d}|0?{d}[./]0?{m}[./]{y}"
               rf"|0?{d} (?:{names}) {y}|(?:{names}) 0?{d},? {y})(?!\d)")
    # Remove the date before screening. May can also be a month name.
    statement, count = re.subn(pattern, " ", excerpt, flags=re.IGNORECASE)
    if (not count or not CHANGE.search(statement) or CAUTION.search(statement)
            or re.search(r"[.!?] ", statement)):
        raise ValueError("Need one explicit English or Polish change sentence with the baseline date. "
                         "For unclear or unsupported wording use also_reported or uncertain.")


def _numbers(text):
    return {v.replace(",", ".") for v in re.findall(r"\d+(?:[.,]\d+)?", text)}


def _history(source, history):
    if not isinstance(history, list) or not 1 <= len(history) <= len(source):
        raise ValueError("Supply at least one dated citation per finding.")
    previous = None
    for item in history:
        fields = {"report", "quote"}
        if not isinstance(item, dict) or set(item) not in (fields, fields | {"series", "slice"}):
            raise ValueError("Use report and quote, optionally with both series and slice.")
        report = source.get(_string(item["report"], 4))
        if not report:
            raise ValueError("Unknown report citation.")
        if previous and report["date"] <= previous:
            raise ValueError("Report dates in each history must be distinct and increasing.")
        previous = report["date"]
        _quote(report["text"], item["quote"])
        if "series" in item:
            series = _string(item["series"], 6)
            if (not re.fullmatch(r"S[0-9]{3,5}", series) or not int(series[1:])
                    or type(item["slice"]) is not int or item["slice"] < 1):
                raise ValueError("Use a series ID and positive one-based slice number.")


def validate(reports, findings):
    """Reject unsupported references. The caller verifies slice range and study date."""
    if not isinstance(reports, list) or not 1 <= len(reports) <= 100:
        raise ValueError("Missing or invalid reports.")
    source = {}
    for report in reports:
        if not isinstance(report, dict) or set(report) != {"id", "date", "text"}:
            raise ValueError("Invalid source report.")
        key = _string(report["id"], 4)
        if not re.fullmatch(r"R[0-9]{3}", key) or key == "R000" or key in source:
            raise ValueError("Invalid or duplicate report ID.")
        _date(report["date"])
        _string(report["text"], TEXT_LIMIT)
        source[key] = report
    if not isinstance(findings, list) or not 1 <= len(findings) <= 100:
        raise ValueError("Supply 1–100 report-backed findings.")
    titles, citations = set(), set()
    for finding in findings:
        fields = {"title", "region", "summary", "change", "history"}
        if not isinstance(finding, dict):
            raise ValueError("Expected a finding object.")
        change = finding.get("change")
        if change == "reported_change":
            fields.update({"baseline", "change_quote"})
        if set(finding) != fields or change not in ("single_report", "also_reported", "reported_change", "uncertain"):
            raise ValueError("Invalid finding fields or comparison category.")
        title = _string(finding["title"], 100)
        summary = _string(finding["summary"], 800)
        region = _string(finding["region"], 20)
        if region not in REGIONS:
            raise ValueError("Unknown region. Choose an English map region or Other.")
        history = finding["history"]
        _history(source, history)
        title_key = " ".join(unicodedata.normalize("NFC", title).casefold().split())
        refs = tuple((item["report"], item["quote"]) for item in history)
        if title_key in titles or (region, refs) in citations:
            raise ValueError("Duplicate finding title or repeated evidence in one region.")
        titles.add(title_key)
        citations.add((region, refs))
        if change != "uncertain" and (change == "single_report") != (len(history) == 1):
            raise ValueError("Comparison category disagrees with the number of cited exams.")
        evidence = [source[key]["date"] + " " + quote for key, quote in refs]
        if change == "reported_change":
            if finding["baseline"] != history[-2]["report"]:
                raise ValueError("Baseline must be the previous cited exam.")
            latest = source[history[-1]["report"]]
            excerpt = finding["change_quote"]
            _check_change(latest["text"], excerpt, _date(source[finding["baseline"]]["date"]))
            if excerpt in history[-1]["quote"] or history[-1]["quote"] in excerpt:
                raise ValueError("Provide separate evidence for the latest finding and its change.")
            evidence.append(excerpt)
        # A new measurement computed by a model is not a reported measurement.
        if _numbers(title + " " + summary) - _numbers(" ".join(evidence)):
            raise ValueError("Title or summary contains numbers absent from the cited text and dates.")
    return findings
