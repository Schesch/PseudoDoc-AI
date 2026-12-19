"""Lokales Windows-11-Paket. Keine Anmeldung, Signatur oder Einreichung."""
import base64
import ctypes
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from msi import verbs
from signing import HERE, VENDOR, inventory, sha256, trusted, windows

STORE = HERE / "store"
ROOT = "FC794CD5-3280-4D26-879D-F03D51496EEF"
SERVERS = ["B74E93B6-2BA8-4A56-90F7-59D545208D8" + str(i) for i in range(len(verbs))]
SHELL = "PseudoDoc.Command.dll"
FAMILY = "Dr.AlexLaimer.PseudoDocDesktop_srrfdtmnjzryc"


def family_name(name, publisher):
    # Windows berechnet die Paketfamilie aus den beiden Manifestwerten.
    class PackageID(ctypes.Structure):
        _fields_ = [("reserved", ctypes.c_uint32), ("architecture", ctypes.c_uint32), ("version", ctypes.c_uint64),
                    ("name", ctypes.c_wchar_p), ("publisher", ctypes.c_wchar_p),
                    ("resourceId", ctypes.c_wchar_p), ("publisherId", ctypes.c_wchar_p)]
    info = PackageID(name=name, publisher=publisher, architecture=9)
    family = ctypes.create_unicode_buffer(128)
    size = ctypes.c_uint32(len(family))
    error = ctypes.windll.kernel32.PackageFamilyNameFromId(ctypes.byref(info), ctypes.byref(size), family)
    if error:
        raise ctypes.WinError(error)
    return family.value


def identity(source=STORE / "Manifest.xml"):
    root = ET.parse(source).getroot()
    data = dict(root.find("{*}Identity").attrib)
    data["PublisherDisplayName"] = root.findtext("{*}Properties/{*}PublisherDisplayName")
    if (family_name(data["Name"], data["Publisher"]) != FAMILY or
            data["ProcessorArchitecture"] != "x64" or data["PublisherDisplayName"] != "Dr. Alex Laimer" or
            root.findtext("{*}Properties/{*}DisplayName") != "PseudoDoc Desktop" or
            root.find(".//{*}VisualElements").get("DisplayName") != "PseudoDoc Desktop" or
            not re.fullmatch(r"[1-9][0-9]{0,4}\.[0-9]{1,5}\.[0-9]{1,5}\.0", data["Version"]) or
            any(int(segment) > 65535 for segment in data["Version"].split("."))):
        raise ValueError("Store-Identität, reservierten Namen und Paketversion prüfen")
    return data


def csharp(sdk, framework):
    metadata = sdk.parents[3] / "UnionMetadata" / sdk.parents[1].name / "Windows.winmd"
    refs = [framework / (name + ".dll") for name in
            ["System.Runtime", "System.Runtime.InteropServices.WindowsRuntime", "System.Runtime.WindowsRuntime"]]
    return ["/define:STORE", *[f"/reference:{file}" for file in [metadata, *refs]]]


def native(sdk, folder, target, test=False):
    vswhere = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft Visual Studio/Installer/vswhere.exe"
    vs = subprocess.check_output([vswhere, "-latest", "-products", "*", "-requires",
                                  "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
                                  "-property", "installationPath", "-utf8"], encoding="utf-8").strip()
    if not vs:
        raise SystemExit("Visual Studio Build Tools mit MSVC x64 fehlen.")
    tools = Path(vs) / "VC/Tools/MSVC"
    compiler = max(tools.iterdir(), key=lambda p: tuple(map(int, p.name.split("."))))
    kit, version = sdk.parents[3], sdk.parents[1].name
    includes = [compiler / "include", *[kit / "Include" / version / p for p in ["shared", "um", "winrt", "ucrt"]]]
    libs = [compiler / "lib/x64", *[kit / "Lib" / version / p / "x64" for p in ["um", "ucrt"]]]
    labels = ",\n".join("{" + ", ".join(f'L"{s}"' for s in group[1:]) + "}" for group in verbs)
    guids = ", ".join('L"{' + value + '}"' for value in SERVERS)
    (folder / "Commands.h").write_text(
        f'#define PD_ROOT "{ROOT}"\nconstexpr ULONG actionCount = {len(verbs)};\n'
        f'constexpr PCWSTR titles[][3] = {{\n{labels}\n}};\nconstexpr PCWSTR servers[] = {{{guids}}};\n',
        encoding="utf-8")
    cl = compiler / "bin/Hostx64/x64/cl.exe"
    source = STORE / ("CommandTest.cpp" if test else "Command.cpp")
    (folder / "Command.def").write_text("EXPORTS\nDllGetClassObject PRIVATE\nDllCanUnloadNow PRIVATE\n")
    subprocess.run([cl, "/nologo", "/std:c++17", "/permissive-", "/W4", "/WX", "/utf-8", "/EHsc",
                    "/MT", "/O2", "/guard:cf", "/DUNICODE", "/D_UNICODE", "/DNOMINMAX",
                    f"/I{folder}", "/external:W0", *[f"/external:I{p}" for p in includes], *([] if test else ["/LD"]),
                    source, f"/Fe:{target}", "/link", "/DYNAMICBASE", "/NXCOMPAT", "/CETCOMPAT", "/GUARD:CF",
                    *[f"/LIBPATH:{lib}" for lib in libs], "ole32.lib", "shell32.lib", "shlwapi.lib", "runtimeobject.lib",
                    "user32.lib", "uuid.lib", "/IMPLIB:Command.lib",
                    "/WX", *([] if test else ["/DEF:Command.def"])], cwd=folder, check=True)


def manifest(stage):
    root = ET.parse(STORE / "Manifest.xml").getroot()
    for _, (prefix, uri) in ET.iterparse(STORE / "Manifest.xml", events=["start-ns"]):
        ET.register_namespace(prefix, uri)
    server = root.find(".//{*}ComServer")
    namespace = server.tag.split("}")[0] + "}"
    surrogate = server.find("{*}SurrogateServer")
    server.remove(surrogate)
    surrogate.find("{*}Class").set("Id", ROOT)
    root.find(".//{*}Verb").set("Clsid", ROOT)
    for (action, *_), clsid in zip(verbs, SERVERS, strict=True):
        exe = ET.SubElement(server, namespace + "ExeServer", Executable="PseudoDoc.Explorer.exe",
                            Arguments=action, DisplayName="PseudoDoc Explorer")
        ET.SubElement(exe, namespace + "Class", Id=clsid)
    server.append(surrogate)
    ET.indent(root)
    ET.ElementTree(root).write(stage / "AppxManifest.xml", encoding="utf-8", xml_declaration=True)


def verify(package, files):
    # Die vom SDK erzeugte Blockliste gegen alle entpackten 64-KiB-Blöcke und
    # jede Datei gegen den vor dem Packen ermittelten SHA-256-Wert prüfen.
    with ZipFile(package) as archive:
        names = archive.namelist()
        if len(set(names)) != len(names) or set(names) != set(files) | {"AppxBlockMap.xml", "[Content_Types].xml"}:
            raise ValueError("Abweichender Paketinhalt")
        blockmap = ET.fromstring(archive.read("AppxBlockMap.xml"))
        if not blockmap.get("HashMethod", "").endswith("#sha256"):
            raise ValueError("Falscher Hashalgorithmus")
        seen = set()
        for item in blockmap.findall("{*}File"):
            name = item.get("Name").replace("\\", "/")
            if name in seen or name not in files or archive.getinfo(name).file_size != int(item.get("Size")):
                raise ValueError(name)
            seen.add(name)
            digest = hashlib.sha256()
            with archive.open(name) as stream:
                for block in item.findall("{*}Block"):
                    data = stream.read(65536)
                    if not data or hashlib.sha256(data).digest() != base64.b64decode(block.get("Hash"), validate=True):
                        raise ValueError(f"MSIX-Block beschädigt: {name}")
                    digest.update(data)
                if stream.read(1) or digest.hexdigest() != files[name]:
                    raise ValueError(name)
        if seen != set(files):
            raise ValueError("Unvollständige MSIX-Blockliste")


def packer(sdk):
    tool = sdk.with_name("makeappx.exe")
    windows("""
        $s=Get-AuthenticodeSignature -LiteralPath $env:PD_PACKER
        if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch '(^|, )O=Microsoft Corporation(,|$)') {
            throw 'Microsoft MakeAppx nicht verifiziert'
        }
    """, PD_PACKER=str(tool))
    return tool


def finish_store(sdk, stage, data):
    tool = packer(sdk)
    folder = stage.parent
    trusted(sdk, stage / VENDOR)
    native(sdk, folder, stage / SHELL)
    subprocess.run(["node", STORE / "assets.mjs", stage / "Assets"], check=True)
    manifest(stage)
    if identity(stage / "AppxManifest.xml") != data:
        raise ValueError("Paketidentität verändert")
    files = inventory(stage, extra=(SHELL,))
    name = f"PseudoDoc-Desktop-{data['Version']}-x64-STORE-UNSIGNED"
    package = folder / (name + ".msix")
    subprocess.run([tool, "pack", "/d", stage, "/p", package, "/h", "SHA256", "/no"], check=True)
    verify(package, files)
    digest = sha256(package)
    report = {"identity": data, "family": FAMILY, "package": package.name, "sha256": digest, "files": files}
    checked = folder / "checked"
    checked.mkdir()
    (checked / "inventory.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    (checked / (package.name + ".sha256")).write_text(f"{digest}  {package.name}\n", encoding="ascii")
    package.rename(checked / package.name)
    out = HERE / "out" / "store" / (name + "-" + digest[:12])
    out.parent.mkdir(parents=True, exist_ok=True)
    checked.rename(out)
    print("MSIX geprüft, unsigniert, keine Einreichung:", out / package.name, len(files), "Dateien")
