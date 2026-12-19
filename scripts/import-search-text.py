"""Import the separate, unaltered Tanzil Simple Clean edition for offline lookup."""
import hashlib
import json
from pathlib import Path
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

DATA = Path(__file__).resolve().parents[1] / "src/data"
URL = "https://tanzil.net/pub/download/index.php?quranType=simple-clean&outType=xml&agree=true"
SHA256 = "140787b7c399b11d54bfa72c237075916084232efa8a4cddf704cc8a2a74b1fe"

with urlopen(Request(URL, headers={"User-Agent": "quran-adhan-qibla-data-import/1"}), timeout=30) as response:
    raw = response.read()
if hashlib.sha256(raw).hexdigest() != SHA256:
    raise ValueError("Review the updated source and attribution before importing")
root = ET.fromstring(raw)
rows = [(int(s.get("index")), int(a.get("index")), a.get("text"))
        for s in root.findall("sura") for a in s.findall("aya")]
verses = json.loads((DATA / "quran.json").read_text(encoding="utf-8"))["verses"]
if len(rows) != 6236 or [(s, a) for s, a, t in rows if t and t.strip()] != [
        (v["surah"], v["number"]) for v in verses]:
    raise ValueError("Simple Clean identifiers differ from the displayed Mushaf")
source = {"source": URL, "sha256": SHA256, "notice": raw.decode().split("<!--", 1)[1].split("-->", 1)[0],
          "text": [t for _, _, t in rows]}
(DATA / "quran-search.json").write_text(json.dumps(source, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
