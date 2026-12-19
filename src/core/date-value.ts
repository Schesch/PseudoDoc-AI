/** Nur eindeutige Kalenderdaten gruppieren; Offsets/Originaltext bleiben unverändert. */
const months = new Map<string, number>([["jänner", 1]]);
for (const locale of ["de", "it", "en"]) {
  const format = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  for (let month = 1; month <= 12; month++) {
    months.set(format.format(new Date(Date.UTC(2024, month - 1, 1))).toLocaleLowerCase(), month);
  }
}

export function canonicalDate(value: string): string | null {
  const text = value.trim().toLocaleLowerCase().replace(/\s+/g, " ");
  let day: number, month: number, year: number;
  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match) {
    year = Number(match[1]); month = Number(match[2]); day = Number(match[3]);
  } else if ((match = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4})$/.exec(text))) {
    day = Number(match[1]); month = Number(match[3]); year = Number(match[4]);
    // Punkt = DE/IT. Slash/Bindestrich können US oder europäisch sein: nicht raten.
    if (match[2] !== ".") {
      if (day <= 12 && month <= 12 && day !== month) return null;
      if (month > 12) [day, month] = [month, day];
    }
  } else if ((match = /^(\d{1,2})\.? ([\p{L}]+) (\d{4})$/u.exec(text))) {
    day = Number(match[1]); month = months.get(match[2]!) ?? 0; year = Number(match[3]);
  } else if ((match = /^([\p{L}]+) (\d{1,2}),? (\d{4})$/u.exec(text))) {
    month = months.get(match[1]!) ?? 0; day = Number(match[2]); year = Number(match[3]);
  } else return null;
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
