"""Lokalisierte Finder-Dienste und native AppKit-Brücke."""
from pathlib import Path
import shutil
import subprocess

root = Path(__file__).resolve().parent
commands = {
    "quick": ("Schnellverarbeitung", "Elaborazione rapida", "Quick processing"),
    "alias": ("Pseudonymisieren", "Pseudonimizza", "Pseudonymise"),
    "redact": ("Schwärzen", "Oscura", "Redact"),
    "text": ("Für KI als Text kopieren", "Copia testo per IA", "Copy text for AI"),
    "edit": ("In PseudoDoc bearbeiten", "Modifica in PseudoDoc", "Edit in PseudoDoc"),
}


def register(info, resources):
    info["CFBundleDevelopmentRegion"] = "de"
    info["CFBundleLocalizations"] = ["de", "it", "en"]
    info["NSServices"] = [dict(NSMenuItem={"default": "PseudoDoc – " + labels[0]},
                              NSMessage="processSelection", NSPortName="PseudoDoc",
                              NSUserData=action, NSSendTypes=["public.file-url", "NSFilenamesPboardType"],
                              NSRequiredContext={}, NSTimeout="20000")
                          for action, labels in commands.items()]
    for i, lang in enumerate(info["CFBundleLocalizations"]):
        folder = resources / (lang + ".lproj")
        folder.mkdir(exist_ok=True)
        strings = {"PseudoDoc – " + labels[0]: "PseudoDoc – " + labels[i] for labels in commands.values()}
        strings["Unavailable"] = ["Auswahl nicht verfügbar", "Selezione non disponibile", "Selection unavailable"][i]
        (folder / "ServicesMenu.strings").write_text(''.join(f'"{k}" = "{v}";\n' for k,v in strings.items()))
        (folder / "Localizable.strings").write_text(f'"Unavailable" = "{strings["Unavailable"]}";\n')


def compile_bridge(ui):
    include = Path(shutil.which("node")).resolve().parents[1] / "include/node"
    subprocess.run(["clang", "-fobjc-arc", "-arch", "arm64", "-mmacosx-version-min=13.0",
                    "-I", include, "-bundle", "-undefined", "dynamic_lookup", "-framework", "AppKit", "-framework", "UserNotifications",
                    root / "native/services.m", "-o", ui / "services.node"], check=True)
    subprocess.run(["codesign", "--force", "--sign", "-", ui / "services.node"], check=True)
