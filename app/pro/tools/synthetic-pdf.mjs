/** Minimale PDF aus Objekten (Standardschrift, bekannte Positionen). */
function pdf(objects) {
  let s = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((b, i) => {
    offsets.push(s.length);
    s += i + 1 + ' 0 obj\n' + b + '\nendobj\n';
  });
  const pos = s.length;
  s +=
    'xref\n0 ' +
    (objects.length + 1) +
    '\n0000000000 65535 f \n' +
    offsets
      .slice(1)
      .map((n) => String(n).padStart(10, '0') + ' 00000 n \n')
      .join('') +
    'trailer\n<< /Size ' +
    (objects.length + 1) +
    ' /Root 1 0 R >>\nstartxref\n' +
    pos +
    '\n%%EOF\n';
  return Buffer.from(s);
}
export function digital({ annotated = false, lines = ['Qf-Testfaden KG liefert sieben Teile.', 'Die Lieferung ist bereit.'] } = {}) {
  const content = [
    '30 475 25 4 re f',
    '30 466 14 3 re f',
    ...lines.map((s, i) => 'BT /F 12 Tf 1 0 0 1 30 ' + (420 - i * 30) + ' Tm (' + s + ') Tj ET'),
  ].join('\n');
  return pdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 480 540] /Resources << /Font << /F 4 0 R >> >> /Contents 5 0 R' +
      (annotated ? ' /Annots [6 0 R]' : '') +
      ' >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream',
    ...(annotated ? ['<< /Type /Annot /Subtype /Text /Rect [10 10 30 30] /Contents (Fiktiver Hinweis) >>'] : []),
  ]);
}
export async function file(p, button, files) {
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), button.click()]);
  await chooser.setFiles(files);
}
