"""Baut das Windows-x64-Paket aus einem frischen, expliziten Dateibestand."""
import argparse
import os
import subprocess
import tempfile
import hashlib
import json
from pathlib import Path
import shutil
import struct
import sys
import urllib.request
from zipfile import ZipFile, ZIP_DEFLATED

here = Path(__file__).resolve().parent
repo = here.parents[1]
desktop = here.parent / "desktop"
sys.path.insert(0, str(desktop))
from notices import third_party
parser = argparse.ArgumentParser(description=__doc__)
mode = parser.add_mutually_exclusive_group()
mode.add_argument("--stage", action="store_true", help="Entwicklungsordner ohne MSI")
mode.add_argument("--candidate", action="store_true", help="Gehärtete Signaturprobe ohne Zertifikat in .work")
mode.add_argument("--signed", action="store_true", help="Authenticode mit Herausgeberprüfung und Zeitstempel")
mode.add_argument("--msix", action="store_true", help="Lokales MSIX für Windows 11 ohne Einreichung")
parser.add_argument("--machine", action="store_true", help="Geräteweites MSI für verwaltete Computer")
parser.add_argument("--zip", action="store_true", help="Zusätzliches unsigniertes Entwickler-ZIP")
args = parser.parse_args()
protected = args.candidate or args.signed or args.msix
if (args.machine and not (args.signed or args.candidate)) or (args.zip and protected):
    parser.error("--machine benötigt --candidate oder --signed, jeweils ohne --zip")
if protected:
    if args.msix:
        import msix
        product = msix.identity()
    from signing import prepare, finish
    settings = prepare(args.signed)
    subprocess.run(["node", here / "build.mjs"], cwd=repo, check=True)
work = here / ".work"
app = work / "app"
version = json.loads((app / "package.json").read_text())["version"]
out = here / "out"
out.mkdir(exist_ok=True)
target = out / f"PseudoDoc-{version}-windows-x64.zip"
runtime = work / "electron-v45.8.1-win32-x64.zip"
expected = "79952d052efe63056a11e868b1261585222a2bad42591d92ee90e7c0e10d1178"
if not runtime.exists():
    url = f"https://github.com/electron/electron/releases/download/v45.8.1/{runtime.name}"
    with urllib.request.urlopen(url, timeout=120) as response, runtime.open("xb") as dest:
        shutil.copyfileobj(response, dest)
with runtime.open("rb") as stream:
    if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
        raise ValueError("Unbekannte Windows-Laufzeit")

manifest = json.loads((app / "manifest.json").read_text())
if protected:
    build_dir = Path(tempfile.mkdtemp(prefix="msix-" if args.msix else "signing-", dir=work))
    stage = build_dir / "payload"
    stage.mkdir()
else:
    stage = Path(tempfile.mkdtemp(prefix="x64-", dir=work))
print("Stage:", stage, flush=True)
with ZipFile(runtime) as base:
    for name in base.namelist():
        if name == "resources/default_app.asar" or name.endswith("/"):
            continue
        if name.startswith("locales/") and name not in ("locales/de.pak", "locales/it.pak", "locales/en-US.pak", "locales/en-GB.pak"):
            continue
        dest = stage / ("PseudoDoc.exe" if name == "electron.exe" else name)
        dest.parent.mkdir(exist_ok=True, parents=True)
        with base.open(name) as source, dest.open("xb") as entry:
            shutil.copyfileobj(source, entry, 1024 * 1024)

exe = stage / "PseudoDoc.exe"
subprocess.run(["node", here / "brand.mjs", exe, version], check=True)
with exe.open("rb") as stream:
    header = stream.read(4096)
offset = struct.unpack_from("<I", header, 60)[0]
if header[:2] != b"MZ" or header[offset:offset+6] != b"PE\0\0\x64\x86":
    raise ValueError("Keine x64-Anwendung")
csc = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
subprocess.run([csc, "/nologo", "/target:winexe", "/platform:x64", "/optimize+", "/codepage:65001",
                *(msix.csharp(settings[0], csc.parent) if args.msix else []),
                f"/win32icon:{work / 'PseudoDoc.ico'}", f"/out:{stage / 'PseudoDoc.Explorer.exe'}",
                here / "Explorer.cs"], check=True)

def copy(source, dest):
    dest.parent.mkdir(exist_ok=True, parents=True)
    shutil.copyfile(source, dest)
    with source.open("rb") as a, dest.open("rb") as b:
        result = hashlib.file_digest(b, "sha256").hexdigest()
        if hashlib.file_digest(a, "sha256").hexdigest() != result:
            raise ValueError(dest)
        return result

bundle = build_dir / "app" if protected else stage / "resources/app"
for name in ["main.cjs", "preload.cjs", "package.json", "manifest.json", "icon.png",
             "host.cjs", "store.cjs", "menu.cjs", "explorer.cjs"]:
    copy(app / name, bundle / name)
models = set()
for item in manifest:
    name = item["path"]
    if ".." in name or name.startswith("/") or "\\" in name or ":" in name or "bards" in name.lower():
        raise ValueError(name)
    if name.startswith("models/"):
        models.add(name)
    if copy(app / "ui" / name, bundle / "ui" / name) != item["sha256"]:
        raise ValueError(name)
if models != {"models/gliner/" + file for file in ("encoder.onnx","boundary-head.onnx","tokenizer.json")}:
    raise ValueError("Modellbestand")
copy(repo / "LICENSE", stage / "LICENSE-PseudoDoc.txt")
copy(repo / "licenses/gliner/LICENSE-APACHE-2.0.txt", stage / "Apache-2.0.txt")
copy(desktop / "NOTICE-exporter.txt", stage / "NOTICE-exporter.txt")
copy(here / ("store/START.txt" if args.msix else "START.txt"), stage / "START.txt")
notice = (desktop / "NOTICE.txt").read_text(encoding="utf-8")
(stage / "NOTICE.txt").write_text(notice + "Electron 45.8.1 für Windows x64, mit PseudoDoc-Symbol und "
    "Versionsdaten. Siehe LICENSE und LICENSES.chromium.html.\n", encoding="utf-8")

# Herkunft des einen eingebetteten Modells, übrige Lizenztexte vollständig beibehalten.
text = third_party(manifest)
start = text.index('{\n  "gliner":')
end = text.index("PseudoDoc – AGPL-", start)
gliner = json.JSONDecoder().raw_decode(text[start:])[0]["gliner"]
end_card = text.index("bards.ai · Modellkarte", end)
licenses = (text[:start].replace("die beiden Modellwerkzeuge", "das Modellwerkzeug") +
            json.dumps({"gliner":gliner}, indent=2) + "\n\n" + text[end:end_card]).replace(
            "GLiNER2.5 Multi und BardsAI EU-PII v3", "GLiNER2.5 Multi")
(stage / "THIRD-PARTY.txt").write_text(licenses, encoding="utf-8")
for file in bundle.rglob("*"):
    if file.suffix in (".cjs",".js",".html",".mjs") and b"bards" in file.read_bytes().lower():
        raise ValueError(file)
if "bards" in licenses.lower():
    raise ValueError("Modellinventar")
if protected:
    (stage / "resources").mkdir(exist_ok=True)
    subprocess.run(["node", here / "harden.mjs", stage, bundle], check=True)
    if args.msix:
        msix.finish_store(settings[0], stage, product)
    else:
        finish(settings, stage, version, args.machine)
    sys.exit(0)
(work / "stage.txt").write_text(str(stage), encoding="utf-8")

def checksum(path):
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    path.with_suffix(path.suffix + ".sha256").write_text(f"{digest}  {path.name}\n")
    print(path, path.stat().st_size, digest)

if args.zip:
    with ZipFile(target, "w", ZIP_DEFLATED, compresslevel=2) as package:
        for path in stage.rglob("*"):
            if path.is_file():
                package.write(path, "PseudoDoc/" + path.relative_to(stage).as_posix())
    with ZipFile(target) as package:
        if package.testzip() is not None or len(package.namelist()) != len(set(package.namelist())):
            raise ValueError("Beschädigtes Paket")
    checksum(target)
if not args.stage:
    from msi import build
    build(stage, version)
