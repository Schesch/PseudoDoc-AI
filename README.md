<p align="center"><img src="public/brand/icon-192.png" alt="PseudoDoc" width="80"></p>

# PseudoDoc

**Protect sensitive information. Keep your documents local.**

[Open the browser editor](https://pseudodoc.org/app/?lang=en) · [Deutsch](https://pseudodoc.org/de/docs/) · [Italiano](https://pseudodoc.org/it/docs/) · [English](https://pseudodoc.org/en/docs/)

Find sensitive text in PDF and Word files, adjust the suggested selections and export a new redacted document. Prepare text with consistent placeholders for use with other tools. The application does not send documents or entity mappings to a server.

![Mac editor with a fictional quotation](public/site/editor-mac.png)

## Availability

| Edition | How to use it |
| --- | --- |
| Browser | [Open the editor](https://pseudodoc.org/app/?lang=en). Try a synthetic sample or prepare the local tools before selecting a file. |
| macOS, Apple silicon | 0.3.0-alpha.1 source preview. No signed or notarized installer. |
| Windows 11, x64 | 0.3.0-alpha.1 source preview. No certified Store package. |

[Download status](https://pseudodoc.org/en/download/) · [Source and license archive](https://pseudodoc.org/source.zip)

Where Chrome or Edge offers an install icon in the editor address bar, you can install **PseudoDoc Web**. It uses the browser edition’s base model and in-memory sessions. Prepare the local tools online before working offline. Clearing browser data removes the cached tools.

## What happens to your files

- The browser caches tools, fonts, OCR data and the base recognition model. It keeps document content in memory. PDF is limited to 100 MB and 100 pages. Supported DOCX files are limited to 10 MB. Scanned pages can require OCR and image output.
- Both desktop previews save original copies, edits, libraries and mappings in the local user profile **without additional application encryption**. Data can remain after uninstall and in backups. Delete unwanted projects in settings. Use synthetic files for development.
- The desktop previews support text PDFs up to 30 pages, selected Word formats and up to 60,000 characters per document. They have no OCR. Projects can share placeholders. File names, exported data and the clipboard can contain sensitive information.
- Selection is optional after successful analysis. The file exporter independently checks the selected removals in the final bytes and blocks unsupported output. Detection can miss names, graphics and contextual clues. Layout can change. No tool can certify anonymity.

## PseudoDoc AI

The [regional ONNX model](https://huggingface.co/Sesch/PseudoDoc-AI/tree/b6017569f7b66be49d21e418a36fae919b614907) adapts Fastino GLiNER2.5 Multi for German and Italian. In an internal six-category comparison the checkpoint covered 913 of 948 annotated spans, versus 532 for the base model. Wider matches count. See the [model card](https://huggingface.co/Sesch/PseudoDoc-AI) for the scope, limitations and a local inference example. Training data and the training pipeline are outside this repository.

## Development

Use Node.js 22.22.3 and pnpm 10.30.3. The web setup downloads approximately 600 MB of pinned assets before any documents are opened.

```sh
pnpm install --frozen-lockfile
node scripts/prepare-web.mjs
pnpm build
pnpm preview
```

Open [localhost](http://127.0.0.1:4175/de/). See [build instructions](docs/build.md) for testing, the public base-model conversion and platform builds.

## Project

[Issues](https://github.com/Schesch/PseudoDoc-AI/issues) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changes](CHANGELOG.md)

Copyright 2026 [Dr. Alex Laimer](https://www.alexlaimer.com/). Code under [AGPL-3.0-or-later](LICENSE), model weights under Apache-2.0. [Third-party notices](licenses/THIRD-PARTY.txt) and [component sources](licenses/sources.json). Personal photography and the author's personal emblem are excluded.
