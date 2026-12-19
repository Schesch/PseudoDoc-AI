"""Prüft ein eigenes Windows-MSI und die daraus installierten oder entpackten Dateien ohne Programmstart."""
import argparse
import json
from pathlib import Path
import re
import subprocess

from signing import HERE, OWN, VENDOR, inventory, prepare, publisher, sha256, trusted


def verify(folder, image, candidate):
    report = json.loads((folder / "inventory.json").read_text(encoding="utf-8"))
    version, scope = report["version"], report["scope"]
    if scope not in ("machine", "user") or not re.fullmatch(r"\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?", version):
        raise ValueError("Unbekanntes Paket")
    # Den erwarteten Herausgeber immer unabhängig vom Prüfling festlegen.
    thumb = None if candidate else publisher()
    name = f"PseudoDoc-{version}-windows-x64-{scope}{'-UNSIGNED' if candidate else ''}.msi"
    if report["publisherThumbprint"] != thumb or report["package"] != name:
        raise ValueError("Herausgeber oder Paketname abweichend")
    package = folder / name
    digest = sha256(package)
    checksum = package.with_suffix(".msi.sha256").read_text(encoding="ascii")
    if report["sha256"] != digest or checksum != f"{digest}  {name}\n":
        raise ValueError("MSI-Prüfsumme abweichend")
    sdk, _ = prepare(False)
    if thumb:
        trusted(sdk, package, thumb)
    files = inventory(image)
    if files != report["files"]:
        raise ValueError("Dateibestand abweichend")
    trusted(sdk, image / VENDOR)
    if thumb:
        for binary in OWN:
            trusted(sdk, image / binary, thumb)
    subprocess.run(["node", HERE / "harden.mjs", image], check=True)
    label = "Interne Probe ohne Herausgeberprüfung" if candidate else "Authenticode geprüft"
    print(f"{label} · {name} · {len(files)} Dateien abgeglichen")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Ordner mit MSI, SHA-256 und eigenem Bauinventar")
    parser.add_argument("image", type=Path, help="Programmordner aus diesem MSI")
    parser.add_argument("--candidate", action="store_true", help="Nur unsignierte interne Probe")
    args = parser.parse_args()
    verify(args.folder.resolve(), args.image.resolve(), args.candidate)
