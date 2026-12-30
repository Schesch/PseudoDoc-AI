// Auch bei negativem Ursprung liegt die Fläche exakt in der viewBox des Zeichens.
export function brandIcon(symbol) {
  const [, x, y, width, height] = symbol.match(/viewBox="(-?\d+) (-?\d+) (\d+) (\d+)"/);
  const plate = `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="12%" fill="#F4F5F3"/>`;
  return symbol.replace(/<svg\b[^>]*>/, tag => tag + '<title>PseudoDoc</title>' + plate);
}
