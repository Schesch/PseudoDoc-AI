import { useMemo } from 'react';
import { cssFont, drawSheet, expectedLines, plan } from './layout';
import type { Doc, Hit, Translate } from './types';

/**
 * Paket 6: Ergebnisseite der Datei für Dritte. Gemeinsame Darstellung für die Ansicht „Ergebnis“ im Editor
 * und die Vorschau im Dialog „Datei weitergeben“. Erwartet die Treffer aus fileHits().
 */
export function ResultPage({
  doc,
  page,
  hits,
  zoom = 1,
  t,
}: {
  doc: Doc;
  page: number;
  hits: Hit[];
  zoom?: number;
  t: Translate;
}) {
  const pg = doc.pages[page]!,
    local = hits.filter((h) => h.page === page),
    areas = (doc.areas ?? []).filter((a) => a.page === page);
  const W = pg.geometry?.width ?? 595,
    H = pg.geometry?.height ?? 740;
  const layout = useMemo(() => {
    if (doc.format !== 'PDF' || !doc.protectedExport) return { sheet: null, failed: false };
    try {
      return { sheet: plan(pg, local, areas), failed: false };
    } catch {
      return { sheet: null, failed: true };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pg, doc.format, doc.protectedExport, hits, page, doc.areas]);
  const scan = useMemo(() => (layout.sheet?.scan ? drawSheet(layout.sheet).toDataURL('image/png') : null), [layout]);
  return (
    <div
      className={doc.format === 'DOCX' ? 'paper word-paper' : 'paper'}
      style={{ width: zoom * 100 + '%', aspectRatio: doc.format === 'DOCX' ? undefined : W + ' / ' + H }}
    >
      {layout.failed ? (
        <p className="notice">{t('Ergebnis derzeit gesperrt.', 'Risultato bloccato.', 'Result blocked.')}</p>
      ) : scan ? (
        <img className="source-image" src={scan} alt={t('Bereinigte Bildseite', 'Pagina immagine ripulita', 'Sanitised image page')} />
      ) : doc.format === 'DOCX' ? (
        <article className="word-result">
          {expectedLines(pg, local, true).map((line, i) => (
            <p key={i}>
              {line
                ? line.split(/(████|\[[^\]]+\])/u).map((x, k) =>
                    x === '████' ? (
                      <span key={k} className="word-bar">
                        ████
                      </span>
                    ) : x.startsWith('[') ? (
                      <b key={k}>{x}</b>
                    ) : (
                      x
                    ),
                  )
                : ' '}
            </p>
          ))}
        </article>
      ) : (
        <>
          {!pg.geometry && (
            <div className="letter-rule">
              <i />
              <i />
            </div>
          )}
          {pg.geometry?.boxes?.map((r, i) => (
            <span
              key={'box' + i}
              className="ink black-bar"
              style={{
                left: (r.x / W) * 100 + '%',
                top: ((H - r.y - r.h) / H) * 100 + '%',
                width: (r.w / W) * 100 + '%',
                height: (r.h / H) * 100 + '%',
              }}
            />
          ))}
          {layout.sheet?.ink.map((ink, i) => (
            <span
              key={i}
              className={'ink ' + (ink.kind === 'bar' ? 'black-bar' : '')}
              style={{
                left: (100 * ink.x) / W + '%',
                top: (100 * (ink.y - ink.size * 0.8)) / H + '%',
                fontSize: (100 * ink.size) / W + 'cqw',
                fontFamily: cssFont(ink.font),
                fontWeight: ink.font === 'Courier-Bold' ? 700 : 400,
                ...(ink.kind === 'bar' ? { width: (100 * ink.width) / W + '%', height: (100 * ink.size) / H + '%' } : {}),
              }}
            >
              {ink.text}
            </span>
          ))}
        </>
      )}
    </div>
  );
}
