"""Erstellt lokal eine mit Developer ID signierte App für die separate Notarisierung."""
import argparse
import hashlib
import plistlib
import re
import subprocess
import tempfile
from pathlib import Path

import package


def run(*args):
    subprocess.run(args, check=True)


def sign(bundle, identity):
    contents = bundle / "Contents"
    frameworks = contents / "Frameworks"
    nested = [path for path in frameworks.rglob("*")
              if path.is_file() and not path.is_symlink() and
              (path.suffix == ".dylib" or path.parent.name == "Helpers" or path.name == "ShipIt")]
    nested.append(contents / "Resources/app/services.node")
    options = ["codesign", "--force", "--options", "runtime", "--timestamp", "--sign", identity]
    for binary in sorted(nested) + sorted(frameworks.glob("*.framework")):
        run(*options, binary)
    # V8 benötigt JIT. Die Prüfung nachgeladener Bibliotheken bleibt aktiv.
    entitlements = bundle.parent / "jit.plist"
    entitlements.write_bytes(plistlib.dumps({"com.apple.security.cs.allow-jit": True}))
    for app in sorted(frameworks.glob("*.app")) + [bundle]:
        run(*options, "--entitlements", entitlements, app)
    run("codesign", "--verify", "--deep", "--strict", "-R=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists", bundle)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("identity", help="SHA-1-Kennung der lokalen Developer ID Application")
    parser.add_argument("directory", type=Path, help="Neuer lokaler Ausgabeordner außerhalb der Cloud-Synchronisation")
    args = parser.parse_args()
    identities = subprocess.check_output(["security", "find-identity", "-v", "-p", "codesigning"], text=True)
    identity = args.identity.upper()
    if not re.fullmatch("[0-9A-F]{40}", identity) or identity + ' "Developer ID Application: ' not in identities:
        raise SystemExit("Keine gültige Developer ID Application mit dieser Kennung")
    with package.runtime.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != package.expected:
            raise SystemExit("Unerwartete Electron-Laufzeit")
    output = args.directory.resolve()
    output.mkdir(mode=0o700)
    package.identifier = "org.pseudodoc.desktop"
    with tempfile.TemporaryDirectory(dir=output) as stage:
        # Bis zur vollständigen Prüfung darf keine App im Ausgabeordner liegen.
        folder = Path(stage)
        package.target = folder / "PseudoDoc.app"
        source = folder / "build"
        source.mkdir()
        package.package(source)
        sign(package.target, identity)
        final = package.target.rename(output / "PseudoDoc.app")
    print(final)


if __name__ == "__main__":
    main()
