/** Input limits (PLAN.md §8 / CLAUDE.md constraint 7).
 *
 *  A document arriving here is untrusted input. The rule for this file is:
 *  refuse clearly and early rather than half-process something and hand the user
 *  a file we cannot vouch for.
 *
 *  The ZIP checks read the sizes DECLARED in the central directory before
 *  anything is decompressed — that is the whole point. Asking JSZip to unpack
 *  first and measuring afterwards is exactly what a zip bomb wants. */

export type RejectionReason =
  | "multiple-files"
  | "too-large"
  | "unsupported-format"
  | "macro-format"
  | "legacy-format"
  | "zip-bomb"
  | "oversized-part"
  | "too-many-entries"
  | "password-protected"
  | "malformed";

export class UnsupportedInputError extends Error {
  constructor(
    readonly reason: RejectionReason,
    message: string,
  ) {
    super(message);
    this.name = "UnsupportedInputError";
  }
}

export interface InputLimits {
  readonly maxFileBytes: number;
  readonly maxZipEntries: number;
  readonly maxUncompressedBytes: number;
  /** Total uncompressed ÷ file size. Office files rarely exceed ~20. */
  readonly maxCompressionRatio: number;
  readonly maxPartBytes: number;
}

export const DEFAULT_LIMITS: InputLimits = {
  maxFileBytes: 100 * 1024 * 1024,
  maxZipEntries: 512,
  maxUncompressedBytes: 300 * 1024 * 1024,
  maxCompressionRatio: 200,
  maxPartBytes: 80 * 1024 * 1024,
};

const MEGABYTES = (bytes: number): string => `${Math.round(bytes / 1024 / 1024)} MB`;

/** Gemeinsame Metadatenprüfung für Dateidialog und Drop, vor arrayBuffer(). */
export function assertFileSelection(files: readonly Pick<File, "name" | "size">[]): void {
  if (files.length !== 1) throw new UnsupportedInputError("multiple-files", "Bitte genau eine Datei auswählen.");
  const file = files[0]!;
  if (!Number.isSafeInteger(file.size) || file.size < 1) throw new UnsupportedInputError("malformed", "Datei ist leer oder ungültig.");
  if (file.size > DEFAULT_LIMITS.maxFileBytes) throw new UnsupportedInputError("too-large", "Datei überschreitet die Eingabegrenze.");
  assertSupportedName(file.name);
}

/** Formats that are out of scope for the MVP, rejected by name so the user gets
 *  a straight answer instead of a parser error. */
export function assertSupportedName(fileName: string): "pdf" | "docx" {
  const name = fileName.toLowerCase();
  if (/\.doc[mx]?$/.test(name) && name.endsWith(".docm")) {
    throw new UnsupportedInputError(
      "macro-format",
      "Makro-Dokumente (.docm) werden nicht unterstützt — bitte ohne Makros speichern.",
    );
  }
  if (name.endsWith(".doc")) {
    throw new UnsupportedInputError(
      "legacy-format",
      "Das alte .doc-Format wird nicht unterstützt — bitte als .docx speichern.",
    );
  }
  if (/\.(xlsx|xlsm|xls|pptx|pptm|odt|ods|rtf|txt)$/.test(name)) {
    throw new UnsupportedInputError(
      "unsupported-format",
      "Im MVP werden nur durchsuchbare PDF und DOCX unterstützt.",
    );
  }
  if (name.endsWith(".pdf")) return "pdf";
  if (name.endsWith(".docx")) return "docx";
  throw new UnsupportedInputError(
    "unsupported-format",
    "Unbekanntes Dateiformat — unterstützt werden PDF und DOCX.",
  );
}

export function assertSizeWithinLimit(
  bytes: Uint8Array,
  limits: InputLimits = DEFAULT_LIMITS,
): void {
  if (bytes.length > limits.maxFileBytes) {
    throw new UnsupportedInputError(
      "too-large",
      `Datei ist größer als ${MEGABYTES(limits.maxFileBytes)} und wird nicht verarbeitet.`,
    );
  }
}

export interface ZipEntryInfo {
  readonly name: string;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const ZIP64_MARKER = 0xffffffff;

/** Read the central directory without touching the compressed data. */
export function readZipEntries(bytes: Uint8Array): ZipEntryInfo[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end-of-central-directory record sits at the end, after an optional
  // comment of up to 64 kB — scan backwards for its signature.
  let eocd = -1;
  const earliest = Math.max(0, bytes.length - 66_000);
  for (let at = bytes.length - 22; at >= earliest; at--) {
    if (view.getUint32(at, true) === EOCD_SIGNATURE) {
      eocd = at;
      break;
    }
  }
  if (eocd === -1) {
    throw new UnsupportedInputError("malformed", "Datei ist kein gültiges ZIP/DOCX-Paket.");
  }

  const entryCount = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const entries: ZipEntryInfo[] = [];

  for (let index = 0; index < entryCount; index++) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== CENTRAL_SIGNATURE) {
      throw new UnsupportedInputError("malformed", "Beschädigtes ZIP-Inhaltsverzeichnis.");
    }
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    if (compressedSize === ZIP64_MARKER || uncompressedSize === ZIP64_MARKER) {
      throw new UnsupportedInputError(
        "too-large",
        "ZIP64-Pakete werden nicht verarbeitet — die Größenangaben sind hier nicht prüfbar.",
      );
    }
    entries.push({
      name: new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength)),
      compressedSize,
      uncompressedSize,
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** Refuse a DOCX whose declared sizes make it a decompression hazard. */
export function assertSafeDocx(bytes: Uint8Array, limits: InputLimits = DEFAULT_LIMITS): void {
  assertSizeWithinLimit(bytes, limits);
  const entries = readZipEntries(bytes);

  if (entries.length > limits.maxZipEntries) {
    throw new UnsupportedInputError(
      "too-many-entries",
      `Paket enthält ${entries.length} Teile — mehr als ${limits.maxZipEntries} werden nicht verarbeitet.`,
    );
  }

  let total = 0;
  for (const entry of entries) {
    if (entry.uncompressedSize > limits.maxPartBytes) {
      throw new UnsupportedInputError(
        "oversized-part",
        `Der Teil „${entry.name}" ist entpackt größer als ${MEGABYTES(limits.maxPartBytes)}.`,
      );
    }
    total += entry.uncompressedSize;
  }

  if (total > limits.maxUncompressedBytes) {
    throw new UnsupportedInputError(
      "zip-bomb",
      `Entpackt ergäbe die Datei ${MEGABYTES(total)} — das übersteigt die Grenze von ${MEGABYTES(limits.maxUncompressedBytes)}.`,
    );
  }

  const ratio = total / Math.max(bytes.length, 1);
  if (ratio > limits.maxCompressionRatio) {
    throw new UnsupportedInputError(
      "zip-bomb",
      `Verdächtiges Kompressionsverhältnis (${Math.round(ratio)}:1) — die Datei wird nicht verarbeitet.`,
    );
  }
}
