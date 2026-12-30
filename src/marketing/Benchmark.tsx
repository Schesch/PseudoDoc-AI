import type { Locale } from '../i18n/editor';
import { copy } from './copy';
// Vollständige Textabdeckung in Prozent, interne Nachrechnung v4.2 (siehe Herkunftsnachweis).
const scores = [
  [39.4, 92.8],
  [88.3, 98.3],
  [92.4, 98.8],
  [63.6, 100],
  [46, 100],
  [49.4, 100],
  [56.1, 96.3],
] as const;
export function Benchmark({ lang }: { lang: Locale }) {
  const c = copy[lang];
  const fmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
  const total = scores[6];
  return (
    <section id="ai" className="benchmark dark">
      <div className="wrap compare">
        <div>
          <p className="kicker">{c.ai}</p>
          <h2>{c.modelTitle}</h2>
          <p className="lead">{c.modelBody}</p>
          <p className="gain">
            <strong>+{fmt.format(total[1] - total[0])}</strong> {c.gain}
          </p>
        </div>
        <div>
          <p className="table-note">{c.tableNote}</p>
          <table>
            <thead>
              <tr>
                <td />
                <th scope="col">{c.base}</th>
                <th scope="col">{c.ai}</th>
              </tr>
            </thead>
            <tbody>
              {scores.map((pair, i) => (
                <tr key={i}>
                  <th scope="row">{c.labels[i]}</th>
                  {pair.map((hits, j) => (
                    <td key={j}>
                      {fmt.format(hits)} %{' '}
                      <span aria-hidden="true">
                        <i style={{ width: hits + '%' }} />
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="fine">{c.note}</p>
        </div>
      </div>
    </section>
  );
}
