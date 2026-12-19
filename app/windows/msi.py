"""Windows Installer für ein Konto oder eine verwaltete Geräteinstallation."""
import hashlib
from pathlib import Path
import subprocess
import uuid
from xml.etree import ElementTree as et

here = Path(__file__).resolve().parent
work = here / ".work"
new = et.SubElement
upgrade = uuid.UUID("2194e8d1-1fd5-49c7-8fd1-60364862c180")
verbs = [
    ("quick", "Schnellverarbeitung", "Elaborazione rapida", "Quick processing"),
    ("alias", "Pseudonymisieren", "Pseudonimizza", "Pseudonymise"),
    ("redact", "Schwärzen", "Oscura", "Redact"),
    ("text", "Für KI als Text kopieren", "Copia come testo per IA", "Copy as text for AI"),
    ("edit", "In PseudoDoc bearbeiten", "Modifica in PseudoDoc", "Edit in PseudoDoc"),
]


def build(stage, version, package=None, *, machine=False, strict=False):
    package = package or here / "out" / f"PseudoDoc-{version}-windows-x64.msi"
    internal = uuid.uuid5(upgrade, "machine") if machine else upgrade
    signed = uuid.uuid5(internal, "authenticode")
    namespace, other = (signed, internal) if strict else (internal, signed)
    registry = "HKLM" if machine else "HKCU"
    run = package.parent if package.parent != here / "out" else work
    wix = et.Element("Wix", xmlns="http://schemas.microsoft.com/wix/2006/wi")
    product = new(wix, "Product", Id="*", Name="PseudoDoc Desktop", Language="1033",
                  Version=version.split("-")[0], Manufacturer="Dr. Alex Laimer", UpgradeCode=str(namespace))
    new(product, "Package", InstallerVersion="500", Compressed="yes", InstallScope="perMachine" if machine else "perUser",
        InstallPrivileges="elevated" if machine else "limited", Platform="x64", Description=f"PseudoDoc {version} · Windows x64")
    new(product, "MajorUpgrade", AllowSameVersionUpgrades="no" if strict else "yes",
        DowngradeErrorMessage="A newer PseudoDoc version is already installed.")
    # Beide Kanäle installieren am selben Ort. Niemals den jeweils anderen
    # Kanal stillschweigend aktualisieren oder parallel dazu installieren.
    new(new(product, "Upgrade", Id=str(other)), "UpgradeVersion", Minimum="0.0.0",
        IncludeMinimum="yes", OnlyDetect="yes", Property="OTHER_PSEUDODOC_CHANNEL")
    new(product, "Condition", Message="Remove the other PseudoDoc edition before switching.").text = (
        "Installed OR NOT OTHER_PSEUDODOC_CHANNEL")
    if strict:
        numeric = product.get("Version")
        new(new(product, "Upgrade", Id=str(namespace)), "UpgradeVersion", Minimum=numeric, Maximum=numeric,
            IncludeMinimum="yes", IncludeMaximum="yes", OnlyDetect="yes", Property="SAME_PSEUDODOC_VERSION")
        new(product, "Condition", Message="This PseudoDoc version is already installed.").text = (
            "Installed OR NOT SAME_PSEUDODOC_VERSION")
    new(product, "MediaTemplate", EmbedCab="yes", CompressionLevel="medium")
    new(product, "Icon", Id="PseudoDoc.ico", SourceFile=str(work / "PseudoDoc.ico"))
    new(product, "Property", Id="ARPPRODUCTICON", Value="PseudoDoc.ico")
    new(product, "Property", Id="ARPCOMMENTS", Value=version + " · Windows x64")
    new(product, "UIRef", Id="WixUI_Minimal")
    new(product, "WixVariable", Id="WixUILicenseRtf", Value=str(run / "License.rtf"))
    license_text = (stage / "LICENSE-PseudoDoc.txt").read_text(encoding="utf-8")
    rtf = license_text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}")
    (run / "License.rtf").write_text(r"{\rtf1\ansi\fs18 " + rtf.replace("\n", "\\par\n") + "}", encoding="ascii",
                                      errors="xmlcharrefreplace")
    target = new(product, "Directory", Id="TARGETDIR", Name="SourceDir")
    if machine:
        programs = new(target, "Directory", Id="ProgramFiles64Folder")
    else:
        local = new(target, "Directory", Id="LocalAppDataFolder")
        programs = new(local, "Directory", Id="Programs", Name="Programs")
    base = new(programs, "Directory", Id="INSTALLDIR", Name="PseudoDoc")
    new(target, "Directory", Id="ProgramMenuFolder")
    feature = new(product, "Feature", Id="Desktop", Title="PseudoDoc", Level="1")
    dirs = {stage: base}

    def component(parent, name, *, file_key=False):
        guid = uuid.uuid5(namespace, name)
        comp = new(parent, "Component", Id="C" + guid.hex, Guid=str(guid), Win64="yes")
        new(feature, "ComponentRef", Id=comp.get("Id"))
        if not file_key:
            new(comp, "RegistryValue", Root=registry, Key=r"Software\PseudoDoc\Components", Name=guid.hex,
                Type="integer", Value="1", KeyPath="yes")
        return comp

    def start_menu(parent, **target):
        shortcut = new(parent, "Shortcut", Id="StartMenu", Directory="ProgramMenuFolder", Name="PseudoDoc",
                       WorkingDirectory="INSTALLDIR", Icon="PseudoDoc.ico", **target)
        new(shortcut, "ShortcutProperty", Key="System.AppUserModel.ID", Value="PseudoDoc.Desktop")

    for p in sorted(stage.rglob("*")):
        parent = dirs[p.parent]
        key = p.relative_to(stage).as_posix()
        if p.is_dir():
            dirs[p] = new(parent, "Directory", Id="D" + uuid.uuid5(upgrade,key).hex, Name=p.name)
            new(component(dirs[p], key), "RemoveFolder", Id="R" + uuid.uuid5(upgrade,key).hex, On="uninstall")
        else:
            comp = component(parent, key, file_key=machine)
            file = new(comp, "File", Id="F" + uuid.uuid5(upgrade,key).hex, Source=str(p))
            if machine:
                file.set("KeyPath", "yes")
                if key == "PseudoDoc.exe":
                    # ICE43 verlangt für normale Verknüpfungen HKCU. Das Gerätepaket
                    # verwendet den MSI-Featureverweis auf die installierte EXE.
                    start_menu(file, Advertise="yes")
    shell = component(base, "Explorer")
    new(shell, "RemoveFolder", Id="RemoveApp", On="uninstall")
    # Leerer Eintrag aktiviert keinen Autostart. Bei der Deinstallation räumt MSI
    # auch einen später von der App gesetzten Startpfad auf.
    if not machine:
        start_menu(shell, Target="[INSTALLDIR]PseudoDoc.exe")
        new(shell, "RegistryValue", Root="HKCU", Key=r"Software\Microsoft\Windows\CurrentVersion\Run",
            Name="PseudoDoc", Type="string", Value="")

    def reg(key, name, value):
        new(shell, "RegistryValue", Root=registry, Key="Software\\Classes\\" + key, Type="string", Value=value,
            **({"Name":name} if name else {}))

    root = r"*\shell\PseudoDoc"
    reg(root, "MUIVerb", "PseudoDoc")
    reg(root, "Icon", "[INSTALLDIR]PseudoDoc.exe,0")
    reg(root, "SubCommands", "")
    reg(root, "MultiSelectModel", "Player")
    reg(root, "AppliesTo", " OR ".join(f'System.FileExtension:=".{ext}"' for ext in ("pdf","docx","dotx","xml")))
    for i, (action, de, it, en) in enumerate(verbs):
        property_id = "VERB" + str(i)
        new(product, "Property", Id=property_id, Value=en)
        for label, languages in ((de,[1031,2055,3079,4103,5127]),(it,[1040,2064])):
            set_label = new(product, "SetProperty", Id=property_id, Value=label, Before="WriteRegistryValues",
                            Action=property_id + str(languages[0]), Sequence="execute")
            set_label.text = " OR ".join("UserLanguageID=" + str(lang) for lang in languages)
        clsid = "{0D597BC0-C99A-46B9-8022-80DCE0AC4ED" + str(i) + "}"
        reg("CLSID\\" + clsid + "\\LocalServer32", "", '"[INSTALLDIR]PseudoDoc.Explorer.exe" ' + action)
        key = root + "\\shell\\0" + str(i) + action
        reg(key, "MUIVerb", "[" + property_id + "]")
        reg(key, "MultiSelectModel", "Player")
        reg(key + "\\command", "DelegateExecute", clsid)
    src = run / "desktop.wxs"
    et.indent(wix)
    et.ElementTree(wix).write(src, encoding="utf-8",xml_declaration=True)
    subprocess.run(["candle.exe","-nologo","-arch","x64",src], cwd=run,check=True)
    subprocess.run(["light.exe","-nologo","-ext","WixUIExtension","-cultures:en-us",
                    *(["-wx"] if strict else []), "-out",package,"desktop.wixobj"], cwd=run,check=True)
    if run != work:
        return
    with package.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    package.with_suffix(".msi.sha256").write_text(f"{digest}  {package.name}\n")
    print(package,package.stat().st_size,digest)


if __name__ == "__main__":
    import json
    source = Path((work / "stage.txt").read_text(encoding="utf-8"))
    build(source,json.loads((source / "resources/app/package.json").read_text())["version"])
