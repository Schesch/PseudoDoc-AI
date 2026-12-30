"""Prüft die tatsächlichen Registrierungsdaten beider Systeme ohne Installation."""
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
import xml.etree.ElementTree as ET

here = Path(__file__).resolve().parents[1]
windows = here.parent / "windows"
sys.path[:0] = [str(here), str(windows)]
from native_bundle import register
import msix

with TemporaryDirectory(dir=here / ".work") as tmp:
    stage = Path(tmp)
    info = {}
    register(info, stage)
    actions = ["custom", "alias", "redact"]
    assert [s["NSUserData"] for s in info["NSServices"]] == actions
    assert [s["NSMenuItem"]["default"] for s in info["NSServices"]] == [
        "PseudoDoc: Benutzerdefiniert", "PseudoDoc: Pseudonymisieren", "PseudoDoc: Schwärzen"]
    msix.manifest(stage)
    manifest = stage / "AppxManifest.xml"
    root = ET.parse(manifest).getroot()
    assert [n.get("Arguments") for n in root.findall(".//{*}ExeServer")] == actions
    for i, lang in enumerate(["de", "it", "en"]):
        labels = (stage / f"{lang}.lproj/ServicesMenu.strings").read_text()
        assert all(f'= "PseudoDoc: {verb[i+1]}"' in labels for verb in msix.verbs)
    assert [node.get("Name") for node in root.findall("{*}Capabilities/*")] == ["runFullTrust"]
    assert "virtualization" not in manifest.read_text().lower()
    assert msix.FAMILY in (here.parent / "desktop/main.cjs").read_text()
    print("Finder und Explorer: 3 Aktionen, 3 Sprachen. MSIX: nur runFullTrust.")
