import { useState } from 'react';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { categoryName, type Locale } from '../i18n/editor';
import { sampleText } from '../i18n/sample';
import findings from '../generated/demo-findings.json';
import { copy } from './copy';
import { demoCopy } from './demo-copy';
import { demoLines } from './demo-document';

type Kind = keyof typeof demoCopy.de.labels;
type Mark = { start: number; end: number; kind: Kind };
function kind(type: string, firm: boolean): Kind {
  if (type === 'ORGANIZATION') return firm ? 'firm' : 'other';
  const kinds: Record<string, Kind> = {
    PERSON: 'person',
    ADDRESS: 'address',
    EMAIL: 'email',
    'BANK-ACCOUNT': 'iban',
    DATE: 'date',
    PROJECT: 'project',
  };
  return kinds[type] ?? 'other';
}
function exampleData(lang: Locale, index: number) {
  const d = demoCopy[lang],
    c = copy[lang];
  if (index === 0)
    return {
      lines: demoLines(lang, 'pdf'),
      prepared: findings.documents[`${lang}-pdf`].spans.map((s) => ({
        start: s.start,
        end: s.end,
        kind: kind(s.type, s.text === d.client),
      })),
    };
  // Die zwei weiteren Muster haben von Hand festgelegte Stellen.
  const person = 'Nora Testini',
    firm = 'Faltbogen GmbH',
    iban = 'IT60 X054 2811 1010 0000 0123 456';
  const [title, subtitle, body, deadline] = index === 1 ? c.invoice : c.contract;
  const lines = [
    firm,
    d.date,
    title!,
    subtitle!,
    index === 1 ? body! : person + ' ' + body,
    deadline + ' ' + d.appointment,
    d.address,
    index === 1 ? iban : 'nora@mail.example',
    person,
  ];
  const fields: [string, Kind][] = [
    [person, 'person'],
    [firm, 'firm'],
    [d.address, 'address'],
    [d.date, 'date'],
    [d.appointment, 'date'],
    [iban, 'iban'],
    ['nora@mail.example', 'email'],
  ];
  const raw = lines.join('\n\n');
  const prepared: Mark[] = [];
  for (const [text, kind] of fields)
    for (let start = raw.indexOf(text); start >= 0; start = raw.indexOf(text, start + text.length))
      prepared.push({ start, end: start + text.length, kind });
  return { lines, prepared };
}
type Pane = 'review' | 'result';
function Example({
  lang,
  index,
  mode,
  mobile,
  setMobile,
  onEdit,
}: {
  lang: Locale;
  index: number;
  mode: number;
  mobile: Pane;
  setMobile: (pane: Pane) => void;
  onEdit: () => void;
}) {
  const c = copy[lang],
    d = demoCopy[lang],
    { lines, prepared } = exampleData(lang, index),
    raw = lines.join('\n\n');
  const [marks, setMarks] = useState<Mark[]>(prepared);
  function toggle(hit: Mark) {
    onEdit();
    setMarks((old) =>
      old.some((m) => m.start === hit.start) ? old.filter((m) => m.start !== hit.start) : [...old, hit],
    );
  }
  function alias(hit: Mark) {
    const values = [
      ...new Set(
        marks
          .filter((m) => m.kind === hit.kind)
          .sort((a, b) => a.start - b.start)
          .map((m) => raw.slice(m.start, m.end)),
      ),
    ];
    const mapped: Partial<Record<Kind, string>> = { person: 'PERSON', firm: 'ORGANIZATION', address: 'ADDRESS' };
    const key = mapped[hit.kind];
    const label = key ? categoryName(key, lang) : d.labels[hit.kind][0];
    return '[' + label + '\u00a0' + (values.indexOf(raw.slice(hit.start, hit.end)) + 1) + ']';
  }
  function sheet(result: boolean) {
    let pos = 0;
    return (
      <article className="sample-letter" aria-label={result ? d.result : d.review}>
        {lines.map((line, i) => {
          const start = pos,
            end = start + line.length;
          pos = end + 2;
          const stops = [
            ...new Set([
              start,
              end,
              ...prepared.flatMap((m) => [m.start, m.end]).filter((x) => x > start && x < end),
            ]),
          ].sort((a, b) => a - b);
          return (
            <p className={'letter-line line-' + i} key={i}>
              {stops.slice(0, -1).map((a, j) => {
                const text = raw.slice(a, stops[j + 1]),
                  covers = (m: Mark) => m.start <= a && a < m.end;
                const active = marks.some(covers);
                if (result) {
                  const choice = marks.find(covers);
                  if (!choice || mode === 0) return <span key={a}>{text}</span>;
                  if (mode === 2)
                    return (
                      <span className="alias" key={a}>
                        {alias(choice)}
                      </span>
                    );
                  return (
                    <span className="ink-mask" key={a}>
                      ████
                    </span>
                  );
                }
                const hit = prepared.find(covers);
                if (!hit) return <span key={a}>{text}</span>;
                return (
                  <button
                    key={a}
                    data-kind={hit.kind}
                    className={'sample-hit' + (active ? ' marked' : '')}
                    aria-pressed={active}
                    aria-label={
                      raw.slice(hit.start, hit.end) +
                      ' | ' +
                      (active && mode !== 0 ? (mode === 2 ? c.alias : d.marked) : d.visible)
                    }
                    onClick={() => toggle(hit)}
                  >
                    {text}
                  </button>
                );
              })}
            </p>
          );
        })}
      </article>
    );
  }
  const counts = (Object.keys(d.labels) as Kind[]).flatMap((k) => {
    const n = marks.filter((m) => m.kind === k).length;
    const label = k === 'firm' && index !== 0 ? c.company : d.labels[k][n === 1 ? 0 : 1];
    return n ? [n + '\u00a0' + label] : [];
  });
  return (
    <>
      <div className="sample-toggle">
        {(['review', 'result'] as const).map((k) => (
          <button key={k} aria-pressed={mobile === k} onClick={() => setMobile(k)}>
            {d[k]}
          </button>
        ))}
      </div>
      <div className={'sample-spread show-' + mobile}>
        <div className="sample-pane sample-input">
          <h3>{d.review}</h3>
          {sheet(false)}
          <div className="export-info">
            <strong>{d.meta}</strong>
            <p>{d.pdf}</p>
          </div>
        </div>
        <div className="sample-pane sample-output">
          <h3>{d.result}</h3>
          {sheet(true)}
          <div>
            <p className="sample-count" aria-live="polite">
              {counts.length
                ? [c.original, d.counts, c.aliasCount][mode] + ' ' + (mode ? counts.join(', ') : '')
                : c.original}
            </p>
            {mode === 2 && <p className="fine">{c.aliasHint}</p>}
          </div>
        </div>
      </div>
    </>
  );
}
export function Demo({ lang }: { lang: Locale }) {
  const c = copy[lang],
    [mobile, setMobile] = useState<Pane>('review'),
    [index, setIndex] = useState(0),
    [mode, setMode] = useState(1);
  return (
    <section id="demo" className="demo-section wrap block" aria-labelledby="demo-title">
      <div className="intro">
        <h2 id="demo-title">{c.demoTitle}</h2>
        <p className="demo-hint">{c.demoHint}</p>
        <p className="mobile-hint">{c.mobileHint}</p>
      </div>
      <div className="demo-frame">
        <div className="demo-bar">
          <div className="example-choice">
            <select
              aria-label={c.exampleLabel}
              value={index}
              onChange={(e) => setIndex(Number(e.target.value))}
            >
              {c.examples.map((name, i) => (
                <option value={i} key={i}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
          <div className="switch modes" role="group" aria-label={c.preview}>
            {[c.original, c.redact, c.alias].map((label, i) => (
              <button
                key={i}
                aria-pressed={mode === i}
                onClick={() => {
                  setMode(i);
                  setMobile('result');
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <Example
          key={lang + index}
          lang={lang}
          index={index}
          mode={mode}
          mobile={mobile}
          setMobile={setMobile}
          onEdit={() => {
            if (mode === 0) setMode(1);
          }}
        />
      </div>
      <div className="demo-action">
        <a className="button" href={'/app/?lang=' + lang}>
          {sampleText[lang].own}
          <ArrowUpRight size={17} />
        </a>
      </div>
    </section>
  );
}
