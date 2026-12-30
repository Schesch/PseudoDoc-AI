"""Erstellt aus der geprüften App eine schreibgeschützte DMG, ohne Upload."""
import argparse
import hashlib
import json
import plistlib
import subprocess
import tempfile
from pathlib import Path

from dmgbuild import build_dmg
from ds_store import DSStore

here = Path(__file__).resolve().parent
icons = {"PseudoDoc.app": (170, 184), "Applications": (530, 184)}


def run(*args):
    subprocess.run(args, check=True)


def validate(bundle):
    resources = bundle / "Contents/Resources/app"
    version = json.loads((here.parent / "desktop/package.json").read_text())["version"]
    if bundle.name != "PseudoDoc.app" or json.loads((resources / "package.json").read_text())["version"] != version:
        raise ValueError("Falsche App oder abweichende Version")
    for source in [here / "install.cjs", here.parent / "desktop/main.cjs"]:
        if (resources / source.name).read_bytes() != source.read_bytes():
            raise ValueError("Startprüfung stimmt nicht überein")
    run("codesign", "--verify", "--deep", "--strict", bundle)


def verify(image):
    run("hdiutil", "verify", "-quiet", image)
    data = subprocess.check_output(["hdiutil", "attach", "-readonly", "-nobrowse", "-noautoopen", "-plist", image])
    item = next(e for e in plistlib.loads(data)["system-entities"] if "mount-point" in e)
    try:
        volume = Path(item["mount-point"])
        if {p.name for p in volume.iterdir() if not p.name.startswith(".")} != set(icons):
            raise ValueError("Unerwarteter Inhalt im Installationsfenster")
        if (volume / "Applications").readlink() != Path("/Applications"):
            raise ValueError("Falsches Ziel für Programme")
        if not (volume / ".background.tiff").is_file() or not (volume / ".VolumeIcon.icns").is_file():
            raise ValueError("Fenstergestaltung fehlt")
        with DSStore.open(str(volume / ".DS_Store"), "r") as store:
            if (store["."]["icvp"]["backgroundType"] != 2 or
                    any(store[name]["Iloc"] != pos for name, pos in icons.items())):
                raise ValueError("Fehlerhafte Finder-Ansicht")
        validate(volume / "PseudoDoc.app")
    finally:
        run("hdiutil", "detach", "-quiet", item["dev-entry"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--identity", help="Kennung der Developer ID Application für die DMG")
    args = parser.parse_args()
    app = args.app.resolve()
    target = args.output.absolute()
    if target.suffix != ".dmg" or target.exists() or target.is_symlink():
        raise SystemExit("Neue Ausgabedatei mit Endung .dmg angeben")
    validate(app)
    if args.identity:
        run("xcrun", "stapler", "validate", app)
        run("spctl", "--assess", "--type", "execute", app)
    with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        folder = Path(tmp)
        image = folder / "PseudoDoc.dmg"
        run("node", here / "dmg-window.mjs", folder)
        build_dmg(str(image), "PseudoDoc", settings={
            "format": "ULFO",
            "files": [str(app)],
            "symlinks": {"Applications": "/Applications"},
            "icon": str(app / "Contents/Resources/PseudoDoc.icns"),
            "background": str(folder / "window.png"),
            "window_rect": ((250, 140), (700, 492)),
            "icon_locations": icons,
            "icon_size": 112,
            "text_size": 14,
        })
        if args.identity:
            run("codesign", "--sign", args.identity, "--timestamp", image)
            run("codesign", "--verify", "--strict", image)
        verify(image)
        # Keine parallel erzeugte Datei ersetzen.
        target.hardlink_to(image)
    with target.open("rb") as stream:
        print(hashlib.file_digest(stream, "sha256").hexdigest(), target)


if __name__ == "__main__":
    main()
