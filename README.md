# PseudoDoc

**Find and redact sensitive information in PDFs and Word documents on your own device.** PseudoDoc is free and open source. You can try it without an account.

[Open the editor](https://pseudodoc.org/app/?lang=en) · [Download options](https://pseudodoc.org/en/download/) · [Deutsch](https://pseudodoc.org/de/docs/) · [Italiano](https://pseudodoc.org/it/docs/) · [English](https://pseudodoc.org/en/docs/)

## Try it with a sample

Imagine you need to share a quotation. You want to keep the prices and remove the customer's name and address.

1. Open a sample in the [browser editor](https://pseudodoc.org/app/?lang=en).
2. Look at the highlighted text. Add anything the detector missed and deselect details you want to keep.
3. Export a new copy. Open it to see what the recipient will get. The original stays unchanged.

If you only need the text, you can replace repeated names with consistent placeholders and copy the result. PseudoDoc never sends your document to an AI service.

![The desktop editor showing suggested redactions in a fictional quotation](public/site/editor-mac.png)

## Which edition should I use?

| | Browser | Desktop |
| --- | --- | --- |
| Get started | [Use it now](https://pseudodoc.org/app/?lang=en) | [Check availability](https://pseudodoc.org/en/download/) for Windows 11 x64 and Apple silicon Macs with macOS 13 or later |
| Best for | A single document, including scanned PDFs with OCR | Several documents that share names or need the same placeholders |
| Supported files | PDFs up to 100 MB and 100 pages, supported DOCX files up to 10 MB | Text PDFs up to 30 pages and supported Word files, up to 60,000 characters per document. No OCR |
| Where work is saved | Document content stays in memory | Projects, original copies, edits and mappings stay in your local user profile |

**Browser.** Set up the local tools while online before opening your own files. Chrome and Edge can offer an install icon in the address bar. This installs the web edition. Clearing browser data removes its cached tools.

**Mac.** [Get the signed and notarized preview](https://github.com/Schesch/PseudoDoc-AI/releases/tag/v0.3.0-alpha.2). Unzip the file, drag PseudoDoc into Applications and open it there.

**Windows.** The Store edition is awaiting release. [Check the download page](https://pseudodoc.org/en/download/?os=windows) for availability.

**Desktop privacy.** Use fictional documents for this preview. The desktop app saves project data **without additional encryption**. You can delete it in Settings. Copies can remain after uninstall or in backups.

## How reliable is detection?

The desktop app combines rules with [PseudoDoc AI](https://huggingface.co/Sesch/PseudoDoc-AI), a model adapted for German and Italian documents. The browser uses the underlying Fastino GLiNER2.5 Multi model. The [model card](https://huggingface.co/Sesch/PseudoDoc-AI#evaluation-and-limitations) explains the evaluation and includes a local example.

The exporter checks the finished file for the selected removals and blocks output when it cannot verify them. It cannot tell whether you selected everything sensitive. Names, graphics and context can still identify people. Check the result before sharing, including the file name and any text you copy.

## Run the web app locally

Use Node.js 22.22.3 and pnpm 10.30.3. The first setup downloads about 600 MB of model and OCR files.

```sh
git clone https://github.com/Schesch/PseudoDoc-AI.git
cd PseudoDoc-AI
pnpm install --frozen-lockfile
node scripts/prepare-web.mjs
pnpm build
pnpm preview
```

Open [the local app](http://127.0.0.1:4175/en/). The [build guide](docs/build.md) covers tests, desktop builds and how to reproduce the browser model.

## Contribute

[Report a bug](https://github.com/Schesch/PseudoDoc-AI/issues) with a fictional example. Keep real documents out of issues and screenshots. [Report security issues privately](SECURITY.md).

[Contributing](CONTRIBUTING.md) · [Changes](CHANGELOG.md) · [Source archive for the live site](https://pseudodoc.org/source.zip)

## License

Copyright 2026 [Dr. Alex Laimer](https://www.alexlaimer.com/). The software is licensed under [AGPL-3.0-or-later](LICENSE). The [PseudoDoc AI weights](https://huggingface.co/Sesch/PseudoDoc-AI) are licensed under Apache-2.0. See [third-party notices](licenses/THIRD-PARTY.txt) and [component sources](licenses/sources.json). Personal photography and the author's personal emblem are excluded.
