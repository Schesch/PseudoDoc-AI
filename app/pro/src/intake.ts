import { Unzip, UnzipInflate } from 'fflate';

/** Paket 6: Importfehler mit Ursache, damit die Meldung Datei und Grund nennen kann. */
export class ImportProblem extends Error {
  constructor(
    readonly file: string,
    readonly reason: 'forms' | 'revisions' | 'size' | 'total' | 'pages' | 'password' | 'count' | 'active' | 'format' | 'resources',
  ) {
    super(reason);
  }
}
/**
 * A5/M2: ZIP-Archive lokal entpacken; nur PDF und DOCX werden übernommen. Gezählt werden die tatsächlich
 * entpackten Bytes, nicht die Angaben im ZIP: höchstens 20 Dateien, je 10 MB und zusammen 40 MB.
 * Beim Überschreiten bricht das Entpacken nach dem laufenden Stück ab.
 */
export async function expandFiles(files: File[]): Promise<File[]> {
  const out: File[] = [];
  let count = 0,
    total = 0;
  const admit = (name: string, size: number) => {
    count++;
    if (count > 20) throw new ImportProblem('', 'count');
    if (size > 10_000_000) throw new ImportProblem(name, 'size');
  };
  const add = (bytes: number) => {
    total += bytes;
    if (total > 40_000_000) throw new ImportProblem('', 'total');
  };
  for (const f of files) {
    if (!/\.zip$/i.test(f.name)) {
      if (/\.(pdf|docx)$/i.test(f.name)) {
        admit(f.name, f.size);
        add(f.size);
        out.push(f);
      }
      continue;
    }
    if (f.size > 40_000_000) throw new ImportProblem('', 'total');
    let problem: unknown = null;
    const unzip = new Unzip();
    unzip.register(UnzipInflate);
    unzip.onfile = (entry) => {
      if (problem || !/\.(pdf|docx)$/i.test(entry.name) || entry.name.startsWith('__MACOSX/')) return;
      const name = entry.name.split('/').at(-1)!,
        chunks: Uint8Array[] = [];
      let size = 0;
      try {
        admit(name, entry.originalSize ?? 0);
      } catch (e) {
        problem = e;
        return;
      }
      entry.ondata = (err, data, final) => {
        if (problem) return;
        try {
          if (err) throw new ImportProblem(name, 'format');
          size += data.length;
          if (size > 10_000_000) throw new ImportProblem(name, 'size');
          add(data.length);
          chunks.push(data);
          if (final) out.push(new File(chunks.map((c) => new Uint8Array(c)), name));
        } catch (e) {
          problem = e;
          entry.terminate();
        }
      };
      entry.start();
    };
    try {
      // M-4: in kleinen Stücken einspeisen; ein Stück von 16 KB entpackt höchstens rund 16 MB, danach greift die Grenze.
      const bytes = new Uint8Array(await f.arrayBuffer()),
        step = 16_384;
      for (let at = 0; at < bytes.length && !problem; at += step)
        unzip.push(bytes.subarray(at, at + step), at + step >= bytes.length);
    } catch {
      problem ??= new ImportProblem(f.name, 'format');
    }
    if (problem) throw problem;
  }
  return out;
}
