"""Signierung eines frisch erzeugten Windows-Pakets. Kein privater Schlüssel im Build."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess

HERE = Path(__file__).resolve().parent
OWN = ["PseudoDoc.exe", "PseudoDoc.Explorer.exe", "dxcompiler.dll", "electron_wer.dll",
       "ffmpeg.dll", "vk_swiftshader.dll", "vulkan-1.dll"]
# Unveränderte Microsoft-Komponente aus dem festgelegten Electron-Archiv.
VENDOR = "d3dcompiler_47.dll"
VENDOR_HASH = "f5c95e919b4ffa1ac71049cd45b9f986d2965e6888395ca2806337985334fa56"


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def windows(script, **values):
    shell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    result = subprocess.run([shell, "-NoProfile", "-NonInteractive", "-Command",
                             "$ErrorActionPreference='Stop';" + script],
                            env={**os.environ, **values, "PSModulePath": str(shell.parent / "Modules")},
                            stdout=subprocess.PIPE, check=True)
    return result.stdout.strip()


def publisher():
    thumb = os.environ.get("PSEUDODOC_CERT_THUMBPRINT", "").strip().upper()
    if not re.fullmatch("[0-9A-F]{40}", thumb):
        raise SystemExit("PSEUDODOC_CERT_THUMBPRINT fehlt oder ist nicht eindeutig.")
    return thumb


def prepare(sign):
    kits = Path(os.environ["ProgramFiles(x86)"]) / "Windows Kits/10/bin"
    choices = [p for p in kits.glob("10.0.*/x64/signtool.exe")
               if re.fullmatch(r"10\.0\.\d+\.\d+", p.parents[1].name)]
    if not choices:
        raise SystemExit("Windows SDK mit SignTool x64 fehlt.")
    sdk = max(choices, key=lambda p: tuple(map(int, p.parents[1].name.split("."))))
    windows("""
        $s=Get-AuthenticodeSignature -LiteralPath $env:PD_SDK
        if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch '(^|, )O=Microsoft Corporation(,|$)') {
            throw 'Microsoft SignTool nicht verifiziert'
        }
    """, PD_SDK=str(sdk))
    if not sign:
        return sdk, None
    thumb = publisher()
    windows(r"""
        $c=Get-Item -LiteralPath ('Cert:\CurrentUser\My\' + $env:PD_SIGNER)
        $eku=$c.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.37' }
        if (!$c.HasPrivateKey -or $c.Thumbprint -ne $env:PD_SIGNER -or !$c.Verify() -or
            $c.Subject -eq $c.Issuer -or $eku.EnhancedKeyUsages.Value -notcontains '1.3.6.1.5.5.7.3.3' -or
            $c.PublicKey.Oid.Value -ne '1.2.840.113549.1.1.1' -or
            $c.PublicKey.Key.KeySize -lt 3072 -or $c.PublicKey.Key.KeySize -gt 4096) {
            throw 'Kein geeignetes RSA-Codesignaturzertifikat'
        }
    """, PD_SIGNER=thumb)
    return sdk, thumb


def trusted(sdk, path, thumb=None):
    # /pa verwendet die Authenticode-Richtlinie. Auch Warncode 2 (z. B. kein
    # Zeitstempel bei /tw) verhindert die Übernahme des Pakets.
    subprocess.run([sdk, "verify", "/pa", "/all", "/tw", path], check=True)
    if thumb:
        windows("""
            $s=Get-AuthenticodeSignature -LiteralPath $env:PD_FILE
            if ($s.Status -ne 'Valid' -or $s.SignatureType -ne 'Authenticode' -or
                $s.SignerCertificate.Thumbprint -ne $env:PD_SIGNER -or !$s.TimeStamperCertificate) {
                throw 'Signatur, Herausgeber oder Zeitstempel ungueltig'
            }
        """, PD_FILE=str(path), PD_SIGNER=thumb)


def sign_one(sdk, path, thumb):
    if not thumb:
        raise ValueError("Keine Signaturidentität")
    # /sha1 wählt das Zertifikat im Windows-Speicher aus. Beide Digests sind SHA-256.
    subprocess.run([sdk, "sign", "/s", "My", "/sha1", thumb, "/fd", "SHA256",
                    "/tr", "http://time.certum.pl", "/td", "SHA256", path], check=True)
    trusted(sdk, path, thumb)


def inventory(stage, *, extra=()):
    paths = sorted(stage.rglob("*"))
    binaries = set()
    for path in paths:
        if path.lstat().st_file_attributes & 0x400:
            raise ValueError("Unerwarteter Verweis im Paket")
        if not path.is_file():
            continue
        with path.open("rb") as source:
            if source.read(2) == b"MZ" or path.suffix.lower() in (
                ".exe", ".dll", ".node", ".ps1", ".psm1", ".com", ".cmd", ".bat", ".vbs",
                ".js", ".cjs", ".mjs", ".msi", ".scr", ".sys", ".wsf", ".hta"
            ):
                binaries.add(path.relative_to(stage).as_posix())
    expected = {*OWN, VENDOR, *extra}
    if binaries != expected:
        raise ValueError(f"Unerwartete oder fehlende Programme: {binaries ^ expected}")
    if sha256(stage / VENDOR) != VENDOR_HASH:
        raise ValueError("Abweichende Microsoft-Komponente")
    return {path.relative_to(stage).as_posix(): sha256(path) for path in paths if path.is_file()}


def finish(settings, stage, version, machine):
    from msi import build
    sdk, thumb = settings
    scope = "machine" if machine else "user"
    destination = HERE / "out" / "signed" / f"{version}-{scope}"
    if thumb and destination.exists():
        raise FileExistsError(destination)
    inventory(stage)
    trusted(sdk, stage / VENDOR)
    if thumb:
        for name in OWN:
            sign_one(sdk, stage / name, thumb)
    subprocess.run(["node", HERE / "harden.mjs", stage], check=True)
    files = inventory(stage)
    package = stage.parent / f"PseudoDoc-{version}-windows-x64-{scope}{'' if thumb else '-UNSIGNED'}.msi"
    build(stage, version, package, machine=machine, strict=bool(thumb))
    if inventory(stage) != files:
        raise ValueError("Dateiänderung während des MSI-Baus")
    if thumb:
        sign_one(sdk, package, thumb)
    digest = sha256(package)
    report = {"version": version, "scope": scope, "publisherThumbprint": thumb,
              "package": package.name, "sha256": digest, "files": files}
    (stage.parent / "inventory.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    checksum = package.with_suffix(".msi.sha256")
    checksum.write_text(f"{digest}  {package.name}\n", encoding="ascii")
    if not thumb:
        print("UNSIGNIERTE PROBE – nur für interne Prüfungen:", package)
        return
    # Erst nach der letzten Prüfung in einen neuen, versionsgebundenen Ordner übernehmen.
    published = stage.parent / "verified"
    published.mkdir()
    for path in [package, checksum, stage.parent / "inventory.json"]:
        shutil.copyfile(path, published / path.name)
    if sha256(published / package.name) != digest:
        raise ValueError("MSI-Kopie abweichend")
    destination.parent.mkdir(parents=True, exist_ok=True)
    published.rename(destination)
    print("Signiertes lokales Paket:", destination / package.name)
