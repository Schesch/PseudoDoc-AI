# Build and test

Use the repository root, Node.js 22.22.3 and pnpm 10.30.3. Use a fresh clone of the matching tag. Install dependencies with `pnpm install --frozen-lockfile`. No private credentials or training data are required. The model downloads below are build steps. The desktop runtime uses bundled files.

## Browser

The combined source tag follows the desktop version. The browser has a separate version, 0.2.0-rc.1, pinned to its prepared synthetic samples.

Run `node scripts/prepare-web.mjs`, `pnpm build` and `pnpm preview`. Open http://127.0.0.1:4175/. The setup fetches only pinned model and OCR assets from the website and validates SHA-256. A public build uses the project emblem in place of personal media.

For an independent rebuild of the web model, run the following in a fresh checkout with Python 3.12 and pip. This downloads the pinned FP32 export from Hugging Face.

```sh
python3 -m venv .model-work/env
.model-work/env/bin/python -m pip install -r scripts/model-conversion-requirements.txt
node scripts/prepare-gliner-browser.mjs
.model-work/env/bin/python scripts/convert-gliner-browser.py
node scripts/install-converted-model.mjs
pnpm assets:prepare --download-ocr
pnpm build
```

For tests, generate synthetic inputs with `node scripts/generate-fixtures.mjs`, run `pnpm typecheck`, `pnpm typecheck:worker` and `pnpm test`. For the site tests, install the pinned browsers with `pnpm exec playwright install chromium webkit`, keep the preview process running, and run `pnpm exec playwright test tests/landing.spec.ts`. PDF readback uses Poppler. Production hosting uses a read-only Cloudflare Worker with same-origin static assets. For local packaging use the exact source archive and manifest from the matching release in `release/`, then `pnpm hosting:package` and `pnpm exec wrangler dev --local --port 4178`.

For a fresh browser session, keep the preview process running and execute `node scripts/inspect-editor.mjs` after generating the fixtures. This test needs Poppler and Playwright Chromium. It uses synthetic files only and checks both export formats online and offline.

The manual [Windows web checks](../.github/workflows/editor.yml) exercise the deployed editor in Edge and the installed web app in Chrome for Testing. To repeat the installation test on a test machine, run `node scripts/inspect-editor.mjs --install`. This installs the web app in a temporary profile, sets standalone mode, closes and reopens the app offline, then uninstalls it. Native desktop packages require separate checks.

## Desktop

Check the platform entry points with `pnpm exec tsc --noEmit -p app/macos/tsconfig.json` and `pnpm exec tsc --noEmit -p app/windows/tsconfig.json`.

Run `node app/desktop/fetch-model.mjs` to verify or download the pinned encoder, head and tokenizer. The custom model uses a separate encoder and L256 head. See `src/detect/gliner.ts` for the label order, word segmentation, windowing and decoding. The released ONNX graphs are the deployment artifacts. They were exported from an adapted checkpoint with gliner25-rs revision 580c57b2a33e1f70a72204db82ef95a44707ec3a and FP16 encoder storage. They are not a training checkpoint.

- macOS 13 or later on Apple silicon requires Command Line Tools, Python 3.11+ and Poppler. Run `python3 -B app/macos/package.py` from a fresh checkout. The local ad-hoc development app is in `app/macos/out.nosync/`. Run `node app/macos/smoke.mjs` with synthetic files. Signing in an unsynced build directory avoids Finder metadata changes.
- Windows 11 x64 requires Python 3.11+, .NET Framework, MSVC x64 and the Windows SDK with MakeAppx and SignTool. Run the following in PowerShell. These commands create an unsigned local Store input. They do not submit or install anything.

```powershell
npm.cmd install --prefix app/windows/.work --no-audit --no-fund --ignore-scripts --save-exact resedit@3.1.1 @resvg/resvg-js@2.6.2 @electron/asar@4.3.4 @electron/fuses@2.1.3
$env:PYTHONUTF8 = '1'
python -B app/windows/package.py --msix
```

Use your own package identity and signing credentials for any redistribution. Never disable platform protections to install unsigned builds. For a renderer check use `node app/windows/build.mjs`, then `node app/windows/store/settings-test.mjs`. Windows uses Edge. Other systems use Playwright Chromium with simulated platform responses.

Maintainers can run [Windows desktop checks](../.github/workflows/windows.yml) manually on a disposable Windows runner. The workflow tests an unsigned MSIX, native commands and a staged app with synthetic documents. It exercises batch jobs, menus, screen sizes and independent PDF and Word readback. The tests use the system clipboard. Binaries and screenshots stay on the disposable runner. A Store installation requires separate testing.

The manual [macOS desktop checks](../.github/workflows/macos.yml) build a local arm64 app on a disposable Mac and test synthetic documents, layout, menu settings, projects and AppKit services. They use a temporary machine because service registration and clipboard tests affect its desktop session. The package is ad hoc signed for development and stays on that machine.

## Signing a macOS build

To build with your own Developer ID Application certificate, first prepare the dependencies, model and Electron runtime as described above. Use a fresh checkout. Your signing key must be available in the local keychain. Use a new output directory outside synced folders.

```sh
security find-identity -v -p codesigning
python3 -B app/macos/sign.py "$SIGNING_IDENTITY_HASH" "$OUTPUT"
export PSEUDODOC_TEST_APP="$OUTPUT/PseudoDoc.app"
codesign --verify --deep --strict "$PSEUDODOC_TEST_APP"
node app/macos/smoke.mjs
```

The signing script leaves the development app intact. It signs the nested components and app with a secure timestamp and hardened runtime. It does not submit the app to Apple. Before distributing it, [notarize the archive and staple the ticket](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow). Repackage the stapled app and verify the downloaded copy with Gatekeeper.

## macOS disk image

Install the following build tools in a Python virtual environment. The background uses local brand assets and fonts. The mounted image must pass signature and Finder layout checks.

```sh
python3 -m pip install dmgbuild==1.6.7 ds-store==1.3.4 mac-alias==2.2.4
pnpm exec playwright install --only-shell chromium
node --test app/macos/tests/install.mjs
python3 -B app/macos/dmg.py "$OUTPUT/PseudoDoc.app" "$OUTPUT/PseudoDoc.dmg" --identity "$SIGNING_IDENTITY_HASH"
```

For development, use a local ad hoc signed build and omit `--identity`. For distribution, the signed build requires the stapled app above. Submit the signed DMG separately to Apple, staple its ticket and validate both tickets. Check the mounted image on a clean Mac and calculate the final SHA-256 after stapling.

```sh
hdiutil verify "$OUTPUT/PseudoDoc.dmg"
xcrun stapler validate "$OUTPUT/PseudoDoc.dmg"
spctl --assess --type open --context context:primary-signature "$OUTPUT/PseudoDoc.dmg"
# Mount the image and set MOUNT_POINT to its actual mount point.
PSEUDODOC_TEST_APP="${MOUNT_POINT:?}/PseudoDoc.app" PSEUDODOC_CHECK_TICKET=1 node app/macos/tests/install-copy.mjs
```
