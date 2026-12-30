import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

const svg = (name: string) => readFileSync('src/brand/pseudodoc-' + name + '.svg', 'utf8');
const hashes = {
  logo: '6a50d081d9bd3709b11fe2d9cc97b08fe81c1025157bef120f052b55a64b6ec2',
  symbol: '3010b6302a2d8bb4c609adb91c3a70a5696d2a5af37163c54b00e266244ca5ea',
  wordmark: 'fed781e8f3dcd6eecf7f51b8fc6be5aa69131ede3bd5e50d8ea24cc7c5a5a657',
};
for (const [name, hash] of Object.entries(hashes)) {
  it('bewahrt die Originaldatei ' + name, () => {
    expect(createHash('sha256').update(svg(name)).digest('hex')).toBe(hash);
  });
}
it('ersetzt auf dunklem Grund ausschließlich die Tintenfarbe', () => {
  const dark = svg('logo-on-dark');
  expect(dark).toEqual(svg('logo').replaceAll('fill="#161923"', 'fill="#FFFFFF"'));
  expect(dark).not.toContain('#161923');
  expect(dark).toContain('#D9F28A');
});
it('legt das Favicon passgenau hinter das unveränderte Zeichen', () => {
  const icon = readFileSync('public/brand/favicon.svg', 'utf8');
  expect(icon).toContain('id="symbol-D"');
  expect(icon).toContain(svg('symbol').split('>\n').slice(1).join('>\n').trim());
  expect(icon).toContain('x="-24" y="-36" width="1359" height="1359"');
});
it('ersetzt das alte Zeichen auch in den eigenständigen Ansichten', () => {
  const stale: string[] = [];
  function scan(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = dir + '/' + entry.name;
      if (entry.isDirectory() && !/^(\.|out|node_modules|dist)/.test(entry.name)) scan(file);
      if (entry.isFile() && /\.(svg|html|[cm]?jsx?|tsx?|css)$/.test(file) &&
          /rect x="24"\s+y="50"/.test(readFileSync(file, 'utf8'))) stale.push(file);
    }
  }
  ['src', 'public/brand', 'app'].forEach(scan);
  expect(stale).toEqual([]);
});
