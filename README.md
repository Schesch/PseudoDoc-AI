<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="src/brand/pseudodoc-logo-on-dark.svg">
    <img alt="PseudoDoc" width="270" src="src/brand/pseudodoc-logo.svg">
  </picture>
</p>

<p align="center">
  <strong>Redact PDFs and Word documents on your own device.</strong><br>
  Free and open source. No account or document upload required.
</p>

<p align="center">
  <a href="https://pseudodoc.org/app/?lang=en"><strong>Try it in your browser</strong></a> ·
  <a href="https://pseudodoc.org/en/download/?os=macos"><strong>Download for Mac</strong></a> ·
  <a href="https://pseudodoc.org/en/download/?os=windows">Windows status</a>
</p>

![The Mac editor highlights the name, company and address in a fictional quotation. The logo and price table are still visible.](public/site/editor-mac.png)

## Try it in a minute

Suppose you want to share a quotation without revealing who the customer is.

1. **Open a sample** in the [browser editor](https://pseudodoc.org/app/?lang=en).
2. **Choose what to hide.** Review the highlighted names and addresses. Add anything missing and keep the details you want to share.
3. **Export a copy.** Open the result and check what the recipient will see. Your original stays unchanged.

Want to share just the text? Choose **Prepare for AI** to replace repeated names with consistent placeholders. You decide where to paste the result.

**User guides** · [Deutsch](https://pseudodoc.org/de/docs/) · [Italiano](https://pseudodoc.org/it/docs/) · [English](https://pseudodoc.org/en/docs/)

## Choose an edition

| | [Browser](https://pseudodoc.org/app/?lang=en) | [Desktop preview](https://pseudodoc.org/en/download/) |
| --- | --- | --- |
| Best for | One document, including scanned PDFs | Projects, batches and reusable libraries |
| PDF | Up to 100 pages and 100 MB, with OCR | Up to 30 pages with selectable text |
| Word | Supported DOCX files up to 10 MB | Supported Word files |
| Storage | Documents stay in memory | Work is saved in your local user profile |
| Detection | GLiNER2.5 Multi | [PseudoDoc AI](https://huggingface.co/Sesch/PseudoDoc-AI), adapted for German and Italian |

**Browser** · Set up the tools online once. You can then work offline. Clearing browser data removes the cached tools.

**Mac** · On Apple silicon with macOS 13 or later, open the [signed and notarized disk image](https://github.com/Schesch/PseudoDoc-AI/releases/tag/v0.3.0-alpha.3). Drag PseudoDoc into Applications, eject the disk image and open the app from Applications.

**Windows** · The Windows 11 x64 edition is awaiting Store approval. [Check availability](https://pseudodoc.org/en/download/?os=windows).

## Before you share

- **Check the selection.** Detection can miss names, images and identifying context. The export check verifies selected removals and blocks the file if verification fails. Review the result and its filename before sharing.
- **Start with sample files.** The desktop preview supports up to 60,000 characters per document. It saves original copies, edits, libraries and mappings without extra app encryption. Use **Settings → Delete all local data** to clear them.
- **Removing the app** clears its local data when you use **Settings → Uninstall PseudoDoc** on Mac or uninstall the Store edition on Windows. Trashing the Mac app in Finder leaves the data in place. External originals, exports and backups are separate.

[Privacy](https://pseudodoc.org/en/privacy/) · [Model evaluation and limits](https://huggingface.co/Sesch/PseudoDoc-AI#evaluation-and-limitations)

## Run locally

Use Node.js 22.22.3 and pnpm 10.30.3. The first setup downloads about 600 MB of model and OCR files.

```sh
git clone https://github.com/Schesch/PseudoDoc-AI.git
cd PseudoDoc-AI
pnpm install --frozen-lockfile
node scripts/prepare-web.mjs
pnpm build
pnpm preview
```

Open [the local site](http://127.0.0.1:4175/en/). The [build guide](docs/build.md) covers tests, desktop packages and model preparation.

## Contribute

[Report a bug](https://github.com/Schesch/PseudoDoc-AI/issues) with a fictional example. Keep real documents out of issues and screenshots. [Report security issues privately](SECURITY.md).

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Source archive for the live site](https://pseudodoc.org/source.zip)

## License

Copyright 2026 [Dr. Alex Laimer](https://www.alexlaimer.com/). The software is licensed under [AGPL-3.0-or-later](LICENSE). The [PseudoDoc AI weights](https://huggingface.co/Sesch/PseudoDoc-AI) are licensed under Apache-2.0. Personal photography and the author's personal emblem are excluded.

[Third-party notices](licenses/THIRD-PARTY.txt) · [Component sources](licenses/sources.json)
