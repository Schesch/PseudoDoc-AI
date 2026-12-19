import { assertDocx, type LayoutNode, type WordBlock } from './types';
import { all, children, is, type XmlElement } from './xml';
import { layoutChildren } from './layout';

const pageProperties = ['type', 'pgSz', 'pgMar', 'cols', 'docGrid'];
export function pageLayout(section: XmlElement) {
  const layout = layoutChildren(section, pageProperties, true);
  const cols = layout.find((n) => n.name === 'cols');
  if (cols?.children.length)
    assertDocx(
      cols.children.length === Number(cols.attributes.num) && cols.children.length <= 45,
      'docxUnsupported',
    );
  return layout;
}

// Nur eindeutig zugeordnete Wechsel im Fließtext. Unterschiedliche Kopfzeilen
// pro Abschnitt brauchen eigene Beziehungen und bleiben vorläufig gesperrt.
export function checkSections(root: XmlElement) {
  const sections = all(root, 'sectPr');
  assertDocx(sections.length <= 100, 'docxResources');
  const accepted = new Set<XmlElement>();
  const blocks = children(root);
  for (const block of blocks) {
    if (is(block, 'sectPr')) {
      assertDocx(block === blocks.at(-1), 'docxUnsupported');
      accepted.add(block);
    }
    if (!is(block, 'p')) continue;
    const props = children(block).find((child) => is(child, 'pPr'));
    if (!props) continue;
    const breaks = children(props).filter((child) => is(child, 'sectPr'));
    assertDocx(breaks.length <= 1, 'docxUnsupported');
    for (const item of breaks) {
      assertDocx(
        children(item).every((c) => pageProperties.some((name) => is(c, name))),
        'docxUnsupported',
      );
      accepted.add(item);
    }
  }
  assertDocx(
    sections.every((section) => accepted.has(section)),
    'docxUnsupported',
  );
  return blocks.find((n) => is(n, 'sectPr'));
}

export function mergedRows(cells: LayoutNode[][][], rows: number[][][], blocks: WordBlock[]) {
  const spans = rows.map((row) => row.map(() => 1));
  type Anchor = { row: number; index: number; width: number };
  let active = new Map<number, Anchor>();
  for (const [row, columns] of cells.entries()) {
    let column = 0;
    const next = new Map<number, Anchor>();
    for (const [index, nodes] of columns.entries()) {
      const props = nodes[0]?.children;
      const width = Number(props?.find((n) => n.name === 'gridSpan')?.attributes.val ?? 1);
      const merge = props?.find((n) => n.name === 'vMerge');
      if (merge?.attributes.val === 'restart') next.set(column, { row, index, width });
      else if (merge) {
        const anchor = active.get(column);
        assertDocx(
          anchor && anchor.width === width && rows[row]![index]!.every((i) => !blocks[i]!.text),
          'docxUnsupported',
        );
        next.set(column, anchor);
        spans[anchor.row]![anchor.index] = row - anchor.row + 1;
        spans[row]![index] = 0;
      }
      column += width;
    }
    active = next;
  }
  return spans;
}

// Strict Open XML benutzt andere Namespace-URIs. Nur diese Kennungen
// angleichen. Sichtbarer Text und Attributwerte bleiben unverändert.
const strict = 'http://purl.oclc.org/ooxml/';
const standard = 'http://schemas.openxmlformats.org/';
const namespaces = new Map([
  [strict + 'wordprocessingml/main', standard + 'wordprocessingml/2006/main'],
  [strict + 'officeDocument/relationships', standard + 'officeDocument/2006/relationships'],
  ...['main', 'wordprocessingDrawing', 'picture'].map(
    (k) => [strict + 'drawingml/' + k, standard + 'drawingml/2006/' + k] as const,
  ),
]);
export function standardPart(root: XmlElement) {
  if (root.namespaceURI !== strict + 'wordprocessingml/main') return root;
  const doc = root.ownerDocument!;
  const ns = (uri: string | null) => namespaces.get(uri ?? '') ?? uri;
  function copy(el: XmlElement): XmlElement {
    const target = doc.createElementNS(ns(el.namespaceURI), el.nodeName);
    for (const a of Array.from(el.attributes)) {
      const uri = ns(a.namespaceURI);
      assertDocx(!target.hasAttributeNS(uri, a.localName ?? a.name), 'docxInvalid');
      target.setAttributeNS(uri, a.name, a.value);
    }
    for (const n of Array.from(el.childNodes)) {
      target.appendChild(n.nodeType === 1 ? copy(n as XmlElement) : n.cloneNode(true));
    }
    return target;
  }
  return copy(root);
}
export function standardRelation(value: string) {
  const prefix = strict + 'officeDocument/relationships/';
  return value.startsWith(prefix)
    ? standard + 'officeDocument/2006/relationships/' + value.slice(prefix.length)
    : value;
}
