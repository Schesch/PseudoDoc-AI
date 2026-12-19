"""Lizenzsammlung mit dem tatsächlich eingebetteten regionalen Modellstand."""
import json
from pathlib import Path

here = Path(__file__).resolve().parent


def third_party(manifest):
    # Der bisherige Pro-Nachweis enthält die Hashes des untrainierten Vergleichsmodells.
    notices = (here.parent / "pro/LICENSES.txt").read_text(encoding="utf-8")
    start = notices.index('{\n  "gliner":')
    end = notices.index('\n}', start) + 2
    provenance = json.loads(notices[start:end])
    provenance["gliner"] = {
        "base": "fastino/gliner2.5-multi-v1@aaecfe45db1d828c963717054ccb868e8ad1f1d5",
        "revision": "PseudoDoc v4.2 B final",
        "files": [x for x in manifest if x["path"].startswith("models/gliner/")],
    }
    return notices[:start].replace("PseudoDoc Pro", "PseudoDoc Desktop") + json.dumps(provenance, indent=2) + notices[end:]
