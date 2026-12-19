"""Erstellt die lokale Apple-Silicon-Alpha. Kein Upload, keine Developer-ID-Signatur."""
import hashlib
import json
from pathlib import Path
from native_bundle import register, compile_bridge
import plistlib
import shutil
import subprocess
import sys
import tempfile

here = Path(__file__).resolve().parent
repo = here.parents[1]
desktop = here.parent / "desktop"
sys.path.insert(0, str(desktop))
from notices import third_party

version = json.loads((desktop / "package.json").read_text())["version"]
identifier = "local.pseudodoc.desktop.alpha"
runtime = here / ".work/electron-v45.8.1-darwin-arm64.zip"
expected = "953b6663354bfe9cc51a2a75eb272d1f661a5c508bb0dab0f00cc94325d595ac"
out = here / "out.nosync"
target = out / "PseudoDoc.app"


def run(*args):
    subprocess.run(args, cwd=repo, check=True)


def icon(folder, destination):
    icons = folder / "PseudoDoc.iconset"
    icons.mkdir()
    for size in (16, 32, 128, 256, 512):
        for scale in (1, 2):
            pixels = str(size * scale)
            path = icons / f"icon_{size}x{size}{'@2x' if scale == 2 else ''}.png"
            subprocess.run(["sips", "-z", pixels, pixels, repo / "public/brand/icon-512.png", "--out", path],
                           stdout=subprocess.DEVNULL, check=True)
    run("iconutil", "-c", "icns", icons, "-o", destination)


def configure(bundle, suffix=""):
    contents = bundle / "Contents"
    plist = contents / "Info.plist"
    info = plistlib.loads(plist.read_bytes())
    original = info.get("CFBundleExecutable", bundle.stem)
    name = original.replace("Electron", "PseudoDoc", 1)
    (contents / "MacOS" / original).rename(contents / "MacOS" / name)
    info.update(CFBundleExecutable=name, CFBundleName=name, CFBundleDisplayName=name,
                CFBundleIdentifier=identifier + suffix, CFBundleVersion="3",
                CFBundleShortVersionString=version.split("-")[0])
    if not suffix:
        register(info, contents / "Resources")
        info.update(CFBundleIconFile="PseudoDoc.icns", LSApplicationCategoryType="public.app-category.productivity",
                    NSHumanReadableCopyright="Alex Laimer · PseudoDoc Desktop")
        for key in list(info):
            if key in ("ElectronAsarIntegrity", "NSAppTransportSecurity") or key.endswith("UsageDescription"):
                del info[key]
    plist.write_bytes(plistlib.dumps(info))
    return bundle.rename(bundle.with_name(name + ".app"))


def package(folder):
    run("unzip", "-q", runtime, "-d", folder)
    bundle = configure(folder / "Electron.app")
    contents = bundle / "Contents"
    resources = contents / "Resources"
    frameworks = contents / "Frameworks"
    for helper in sorted(frameworks.glob("Electron Helper*.app")):
        role = helper.stem.removeprefix("Electron Helper").strip(" ()").lower()
        configure(helper, ".helper" + ("." + role if role else ""))
    (resources / "default_app.asar").unlink()
    (resources / "electron.icns").unlink()
    icon(folder, resources / "PseudoDoc.icns")
    ui = resources / "app"
    run("node", here / "build.mjs", ui)
    compile_bridge(ui)
    manifest = json.loads((ui / "manifest.json").read_text())
    for item in manifest:
        with (ui / "ui" / item["path"]).open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != item["sha256"]:
                raise ValueError(item["path"])
    licenses = resources / "Licenses"
    licenses.mkdir()
    for name in ("LICENSE", "LICENSES.chromium.html"):
        shutil.copyfile(folder / name, licenses / name)
    shutil.copyfile(repo / "LICENSE", licenses / "LICENSE-PseudoDoc.txt")
    shutil.copyfile(repo / "licenses/gliner/LICENSE-APACHE-2.0.txt", licenses / "Apache-2.0.txt")
    shutil.copyfile(desktop / "NOTICE-exporter.txt", licenses / "NOTICE-exporter.txt")
    notice = (desktop / "NOTICE.txt").read_text(encoding="utf-8")
    (licenses / "NOTICE.txt").write_text(notice
        + "Electron 45.8.1 für macOS arm64, lokal als PseudoDoc gebündelt. Siehe LICENSE und LICENSES.chromium.html.\n")
    inventory = third_party(manifest)
    start = inventory.index('{\n  "gliner":')
    end = inventory.index('\n}', start) + 2
    source = json.loads(inventory[start:end])
    inventory = (inventory[:start].replace("die beiden Modellwerkzeuge", "das Modellwerkzeug")
                 + json.dumps({"gliner": source["gliner"]}, indent=2) + "\n\n"
                 + inventory[inventory.index("PseudoDoc – AGPL-", end):inventory.index("bards.ai · Modellkarte")])
    inventory = inventory.replace("GLiNER2.5 Multi und BardsAI EU-PII v3", "GLiNER2.5 Multi")
    if ("bards" in inventory.lower() or "bards" in (resources / "app/ui/index.html").read_text().lower()
            or any("bards" in item["path"] for item in manifest)):
        raise ValueError("Unerwarteter Modellbestand")
    (licenses / "THIRD-PARTY.txt").write_text(inventory)
    # Signatur von innen nach außen, ausschließlich im frisch erzeugten Bundle.
    nested = [p for p in frameworks.rglob("*") if p.is_file() and not p.is_symlink()
              and (p.suffix == ".dylib" or p.parent.name == "Helpers")]
    for component in nested + sorted(frameworks.glob("*.framework")) + sorted(frameworks.glob("*.app")) + [bundle]:
        run("codesign", "--force", "--sign", "-", "--timestamp=none", component)
    run("codesign", "--verify", "--deep", "--strict", bundle)
    run("lipo", contents / "MacOS/PseudoDoc", "-verify_arch", "arm64")
    # iCloud kann am Ziel die Finder-Markierung für Programmpakete ergänzen.
    # Das unveränderte Bundle vor dem Verschieben strikt, die Signatur am Ziel erneut prüfen.
    bundle.rename(target)
    run("chflags", "nohidden", target)
    run("codesign", "--verify", "--deep", target)
    print(target)


if __name__ == "__main__":
    if sys.platform != "darwin":
        raise SystemExit("Für diesen Paketbau ist macOS erforderlich.")
    if target.exists() or target.is_symlink():
        raise SystemExit("Vorhandene PseudoDoc.app zuerst verschieben. Sie wird nicht überschrieben.")
    runtime.parent.mkdir(exist_ok=True)
    out.mkdir(exist_ok=True)
    if not runtime.exists():
        url = f"https://github.com/electron/electron/releases/download/v45.8.1/{runtime.name}"
        with tempfile.TemporaryDirectory(dir=runtime.parent) as temp:
            download = Path(temp) / runtime.name
            run("curl", "-fsSL", "--retry", "2", "-o", download, url)
            download.rename(runtime)
    with runtime.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
            raise ValueError("Unbekannte Electron-Laufzeit")
    # Außerhalb synchronisierter Ordner signieren. Der temporäre Bauordner wird danach entfernt.
    with tempfile.TemporaryDirectory(prefix="pseudodoc-") as stage:
        package(Path(stage))
