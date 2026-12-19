import { OPS, type PDFPageProxy } from 'pdfjs-dist';
// Die Breiten der tatsächlich eingebetteten Zeichen verwenden. Die Gesamtlänge muss
// zur Textzeile passen. Andernfalls ist ein Teilbereich nicht verlässlich bestimmbar.
export async function glyphWidths(page: PDFPageProxy) {
  const ops = await page.getOperatorList();
  const runs = new Map<string, number[][]>();
  const colors = new Map<string, string>(),
    fontColors = new Map<string, string>();
  const stack: { font: string; fill: string }[] = [];
  let font = '';
  let fill = '#000000';
  let count = 0;
  for (const [i, op] of ops.fnArray.entries()) {
    if (op === OPS.save) stack.push({ fill, font });
    if (op === OPS.restore) ({ fill, font } = stack.pop() ?? { fill: '#000000', font: '' });
    if (op === OPS.setFont) font = ops.argsArray[i]?.[0];
    if (op === OPS.setFillRGBColor) fill = ops.argsArray[i]?.[0];
    if (op !== OPS.showText) continue;
    const glyphs = ops.argsArray[i]?.[0];
    if (!Array.isArray(glyphs) || (count += glyphs.length) > 150000) throw Error('resources');
    let text = '',
      distance = 0;
    const widths = [0];
    for (const g of glyphs) {
      if (typeof g === 'number') {
        distance -= g;
        continue;
      }
      if (typeof g?.unicode !== 'string' || g.unicode.length !== 1 || !Number.isFinite(g.width) || g.width < 0) {
        text = '';
        break;
      }
      text += g.unicode;
      distance += g.width;
      if (distance <= widths.at(-1)!) {
        text = '';
        break;
      }
      widths.push(distance);
    }
    if (!text) continue;
    fontColors.set(font, fontColors.has(font) && fontColors.get(font) !== fill ? '' : fill);
    colors.set(text, colors.has(text) && colors.get(text) !== fill ? '' : fill);
    const group = runs.get(text) ?? [];
    group.push(widths);
    runs.set(text, group);
  }
  const advances = (text: string, size: number, total: number) => {
    const candidates = runs.get(text)?.filter((v) => Math.abs((v.at(-1)! * size) / 1000 - total) < 0.08);
    if (!candidates?.length) return;
    const first = candidates[0]!;
    if (candidates.some((a) => a.some((n, i) => first[i] !== n))) return;
    return first.map((n) => (n * size) / 1000);
  };
  return { advances, colors, fontColors };
}
