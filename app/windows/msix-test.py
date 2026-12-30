"""Lokale Prüfung eines selbst gebauten, noch unsignierten MSIX. Keine Installation."""
import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET

import msix
from signing import HERE, VENDOR, inventory, prepare, sha256, trusted


def check(condition, reason):
    if not condition:
        raise ValueError(reason)


def check_manifest(image, expected):
    manifest = image / "AppxManifest.xml"
    check(msix.identity(manifest) == expected, "Identität oder Version abweichend")
    root = ET.parse(manifest).getroot()
    check([n.get("Name") for n in root.findall("{*}Capabilities/*")] == ["runFullTrust"], "Berechtigungen")
    check(not any("virtualization" in node.tag.lower() or "Excluded" in node.tag for node in root.iter()),
          "Keine Ausnahme für Dateien oder Registry zulassen")
    check([v[0] for v in msix.verbs] == ["custom", "alias", "redact"], "Explorer-Aktionen")
    check({n.get("Language") for n in root.findall("{*}Resources/*")} == {"de-DE", "it-IT", "en-US"}, "Sprachen")
    startup = root.find(".//{*}StartupTask")
    check(startup.get("Enabled") == "false" and startup.get("TaskId") == "PseudoDocLogin", "Autostart")
    check(root.find(".//{*}Verb").get("Clsid") == msix.ROOT, "Explorer-Menü")
    shell = root.find(".//{*}SurrogateServer/{*}Class")
    check(shell.get("Id") == msix.ROOT and shell.get("Path") == msix.SHELL, "COM-Surrogat")
    extension = (image / msix.SHELL).read_bytes()
    check(b"DllGetClassObject\0" in extension and b"DllCanUnloadNow\0" in extension, "COM-Exporte")
    helper = (image / "PseudoDoc.Explorer.exe").read_bytes()
    check(all(key.encode("utf-16le") in helper for key in
              [startup.get("TaskId"), "--startup-status", "--startup-enable", "--startup-disable"]),
          "Autostart-ID oder Helferbefehle abweichend")
    for server, verb, guid in zip(root.findall(".//{*}ExeServer"), msix.verbs, msix.SERVERS, strict=True):
        check(server.get("Executable") == "PseudoDoc.Explorer.exe" and server.get("Arguments") == verb[0]
              and server.find("{*}Class").get("Id") == guid, "COM-Aktion")
        check(("{" + guid + "}").encode("utf-16le") in extension and guid[:-1].encode("utf-16le") in helper
              and verb[0].encode("utf-16le") in helper, "COM-Verknüpfung")
        for title in verb[1:]:
            check(title.encode("utf-16le") in extension, "Menütext")
    # Negativfälle auf Kopien im temporären Prüfverzeichnis.
    copy = image.parent / "invalid.xml"
    for field, invalid in [("Name", "Other.App"), ("Publisher", "CN=Example"),
                           ("Version", "0.3.0.0"), ("Version", "1.0.0.1")]:
        tree = ET.parse(manifest)
        tree.find("{*}Identity").set(field, invalid)
        tree.write(copy, encoding="utf-8")
        try:
            msix.identity(copy)
        except (ValueError, OSError):
            continue
        raise ValueError("Fehlerhafte Identität akzeptiert")


def test(package, shell):
    report = json.loads((package.parent / "inventory.json").read_text(encoding="utf-8"))
    digest = sha256(package)
    check(package.name == report["package"] and digest == report["sha256"] and
          (package.with_suffix(".msix.sha256").read_text(encoding="ascii") == f"{digest}  {package.name}\n"),
          "Paketprüfsumme")
    check(report["family"] == msix.FAMILY and report["identity"] == msix.identity(), "Produktidentität")
    msix.verify(package, report["files"])
    sdk, _ = prepare(False)
    with TemporaryDirectory(dir=HERE / ".work", prefix="verify-msix-") as work:
        folder = Path(work)
        image = folder / "image"
        subprocess.run([msix.packer(sdk), "unpack", "/p", package, "/d", image, "/no"], check=True,
                       stdout=subprocess.DEVNULL)
        files = inventory(image, extra=(msix.SHELL,))
        files.pop("AppxBlockMap.xml", None)
        files.pop("[Content_Types].xml", None)
        check(files == report["files"], "Abweichung nach SDK-Extraktion")
        check_manifest(image, report["identity"])
        trusted(sdk, image / VENDOR)
        subprocess.run(["node", HERE / "harden.mjs", image], check=True)
        print(f"{msix.FAMILY} · {len(files)} Dateien · {package.stat().st_size} Bytes · 3 COM-Aktionen")
        if shell:
            # Nur wenn Rechner und Richtlinien diesen expliziten Entwicklertest erlauben.
            harness = folder / "MenuTest.exe"
            msix.native(sdk, folder, harness, test=True)
            samples = [folder / f"Test.{suffix}" for suffix in ["pdf", "docx", "txt"]]
            for sample in samples:
                sample.touch()
            subprocess.run([harness, image / msix.SHELL, *samples], check=True, timeout=60)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    parser.add_argument("--shell", action="store_true", help="Zusätzlicher nativer COM-Menütest an synthetischen Pfaden")
    args = parser.parse_args()
    test(args.package.resolve(), args.shell)
