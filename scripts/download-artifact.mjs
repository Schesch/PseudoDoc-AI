/** Nur Entwicklung, nie App-Laufzeit. Originalpakete: gepinnt, geprüft, nicht im Bundle.
 * node scripts/download-gliner-models.mjs [--verify]
 */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rename, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

export async function verified(path, file) {
  try {
    if ((await stat(path)).size !== file.bytes) return false;
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(path)) hash.update(chunk);
    return hash.digest("hex") === file.sha256;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

export async function downloadFile(url, target, file) {
  if (await verified(target, file)) return;
  const response = await fetch(url, { signal: AbortSignal.timeout(900_000) });
  if (!response.ok || !response.body) throw new Error(`Download fehlgeschlagen: HTTP ${response.status}`);
  await mkdir(dirname(target), { recursive: true });
  const partial = `${target}.partial`;
  const hash = createHash("sha256");
  let bytes = 0;
  await pipeline(Readable.fromWeb(response.body), new Transform({
    transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      hash.update(chunk);
      callback(bytes > file.bytes ? new Error("Download größer als Manifest") : null, chunk);
    },
  }), createWriteStream(partial));
  if (bytes !== file.bytes || hash.digest("hex") !== file.sha256) {
    throw new Error(`Prüfsumme/Größe falsch: ${file.path}. .partial bleibt unfreigegeben.`);
  }
  await rename(partial, target);
}

