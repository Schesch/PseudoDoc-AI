import { XMLSerializer } from '@xmldom/xmldom';
import { zipSync, strToU8 } from 'fflate';
import { parseXml, children } from '../../../src/docx/xml';
import { CONTENT, DOCX_LIMITS as L, assertDocx } from '../../../src/docx/types';
import { readDocx } from '../../../src/docx/read';

const pkg = 'http://schemas.microsoft.com/office/2006/xmlPackage';
// Word-XML (Flat OPC) ist eine andere Verpackung derselben OOXML-Teile.
// Auf die geprüfte DOCX-Pipeline abbilden, das Original bleibt im Arbeitsbereich.
function flatPackage(raw: Uint8Array) {
  assertDocx(raw.length <= L.part, 'docxResources');
  const input = new TextDecoder('utf-8', { fatal: true })
    .decode(raw)
    .replace(/^(\s*(?:<\?xml\s+[^?]*\?>\s*)?)<\?mso-application\s+progid="Word.Document"\s*\?>/, '$1');
  const root = parseXml(strToU8(input)).documentElement!;
  assertDocx(root.namespaceURI === pkg && root.localName === 'package', 'docxUnsupported');
  const parts = children(root);
  assertDocx(parts.length > 0 && parts.length < L.entries, 'docxResources');
  const files: Record<string, Uint8Array> = Object.create(null);
  const types = ['<Types xmlns="' + CONTENT + '">'];
  const serializer = new XMLSerializer();
  let total = 0;
  for (const part of parts) {
    const path = part.getAttributeNS(pkg, 'name') ?? '',
      type = part.getAttributeNS(pkg, 'contentType') ?? '';
    assertDocx(
      part.namespaceURI === pkg &&
        part.localName === 'part' &&
        /^\/[a-zA-Z0-9_./-]+$/.test(path) &&
        !path.includes('..') &&
        !path.includes('//') &&
        /^[\w.+-]+\/[\w.+-]+$/.test(type),
    );
    const key = path.slice(1),
      [payload] = children(part);
    assertDocx(!Object.hasOwn(files, key) && children(part).length === 1 && payload?.namespaceURI === pkg);
    if (payload.localName === 'xmlData') {
      const [element] = children(payload);
      assertDocx(element && children(payload).length === 1 && /\.(?:xml|rels)$/.test(key));
      files[key] = strToU8(serializer.serializeToString(element));
    } else {
      assertDocx(
        payload.localName === 'binaryData' && !children(payload).length && /\.(?:png|jpe?g)$/i.test(key),
        'docxUnsupported',
      );
      files[key] = Uint8Array.from(atob(payload.textContent ?? ''), (s) => s.charCodeAt(0));
    }
    total += files[key]!.length;
    assertDocx(files[key]!.length <= L.part && total <= L.file, 'docxResources');
    types.push('<Override PartName="' + path + '" ContentType="' + type + '"/>');
  }
  files['[Content_Types].xml'] = strToU8(types.join('') + '</Types>');
  return zipSync(files, { level: 0 });
}
export function readWord(raw: Uint8Array, signal: AbortSignal = AbortSignal.timeout(30000)) {
  return readDocx(raw[0] === 80 && raw[1] === 75 ? raw : flatPackage(raw), signal, true);
}
