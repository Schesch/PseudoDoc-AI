import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cssFont, widthOf } from '../../pro/src/layout';
import type { Translate } from '../../pro/src/types';
import type { WordSection, WordRun, WordDocument } from '../../../src/docx/types';
import { readWord, renderPage, lineRect, intersect, pdfKeys, type Rect } from './output';
import { pageText, key, type Entry, type Span, type Mark, type Mask } from './core';
import { problem } from './shared';
import { uuid } from '../../pro/src/types';

export type Context = { spans: Span[]; x: number; y: number };
type Props = {
  d: Entry;
  bytes: Uint8Array;
  zoom: number;
  t: Translate;
  marks?: Mark[];
  area?: boolean;
  selected?: string;
  highlight?: Span;
  select?: (v: Context) => void;
  selectArea?: (id: string) => void;
  update?: (a: Mask) => void;
  error?: (reason: string) => void;
};
const css = (r: Rect): CSSProperties => ({
  left: r.x * 100 + '%',
  top: r.y * 100 + '%',
  width: r.w * 100 + '%',
  height: r.h * 100 + '%',
});
const clamp = (v: number, limit = 1) => Math.max(0, Math.min(v, limit));
const relative = (r: DOMRect, b: DOMRect): Rect => ({
  x: (r.x - b.x) / b.width,
  y: (r.y - b.y) / b.height,
  w: r.width / b.width,
  h: r.height / b.height,
});
function wordKeys(el: HTMLElement, m: Mask) {
  const canvas = el.getBoundingClientRect();
  const pictures = Array.from(el.querySelectorAll<HTMLElement>('[data-image]')).filter((node) =>
    intersect(m, relative(node.getBoundingClientRect(), canvas)),
  );
  const keys: string[] = [];
  for (const node of Array.from(el.querySelectorAll<HTMLElement>('[data-offset]'))) {
    if (!intersect(m, relative(node.getBoundingClientRect(), canvas))) continue;
    const text = node.firstChild as Text | null;
    if (!text || text.nodeType !== 3) continue;
    const range = document.createRange(),
      base = Number(node.dataset.offset);
    let start = -1;
    for (let i = 0; i <= text.length; i++) {
      if (i < text.length) {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
      }
      const on = i < text.length && intersect(m, relative(range.getBoundingClientRect(), canvas));
      if (on && start < 0) start = i;
      if (!on && start >= 0) {
        keys.push(key({ page: m.page, start: start + base, end: i + base }));
        start = -1;
      }
    }
  }
  if (pictures.length > 1) throw Error('geometry');
  if (pictures.length) {
    const image = pictures[0]!,
      box = relative(image.getBoundingClientRect(), canvas);
    const x = clamp((m.x - box.x) / box.w),
      y = clamp((m.y - box.y) / box.h);
    return {
      ...m,
      keys,
      image: image.dataset.image,
      crop: { x, y, w: clamp((m.x + m.w - box.x) / box.w) - x, h: clamp((m.y + m.h - box.y) / box.h) - y },
    };
  }
  if (!keys.length) throw Error('geometry');
  return { ...m, keys, image: undefined };
}
function WordImage({ run }: { run: WordRun }) {
  const ref = useRef<HTMLCanvasElement>(null),
    im = run.image!;
  useEffect(() => {
    const c = ref.current!;
    c.width = im.width;
    c.height = im.height;
    c.getContext('2d')!.putImageData(
      new ImageData(new Uint8ClampedArray(im.rgba), im.width, im.height),
      0,
      0,
    );
  }, [im]);
  return (
    <canvas
      ref={ref}
      data-image={im.id}
      style={{ width: im.cx / 12700 + 'em', maxWidth: '100%', height: 'auto' }}
    />
  );
}
function Word({ s, render }: { s: WordSection; render: (str: string, base: number) => ReactNode }) {
  const block = (i: number) => {
    const b = s.blocks[i]!;
    let offset = b.offset;
    const align = b.layout?.find((n) => n.name === 'jc')?.attributes.val;
    return (
      <p key={i} style={{ textAlign: align === 'center' || align === 'right' ? align : 'left' }}>
        {b.runs.map((r, j) => {
          const start = offset;
          offset += r.text.length;
          const field = (n: string) => r.format?.find((v) => v.name === n)?.attributes.val;
          const sz = Number(field('sz')) / 2,
            color = field('color');
          if (r.image) return <WordImage key={j} run={r} />;
          if (r.pageBreak) return <br key={j} />;
          return (
            <span
              key={j}
              style={{
                textDecorationLine: [
                  r.format?.some((n) => n.name === 'u' && n.attributes.val !== 'none') ? 'underline' : '',
                  r.format?.some(
                    (n) => n.name === 'strike' && !['false', '0', 'off'].includes(n.attributes.val ?? ''),
                  )
                    ? 'line-through'
                    : '',
                ]
                  .filter(Boolean)
                  .join(' '),
                verticalAlign: r.format?.some(
                  (n) => n.name === 'vertAlign' && n.attributes.val === 'superscript',
                )
                  ? 'super'
                  : r.format?.some((n) => n.name === 'vertAlign' && n.attributes.val === 'subscript')
                    ? 'sub'
                    : undefined,
                backgroundColor: r.format
                  ?.find((n) => n.name === 'highlight')
                  ?.attributes.val?.replace('darkYellow', '#808000'),
                fontWeight: r.bold ? 700 : 400,
                fontStyle: r.italic ? 'italic' : 'normal',
                color: color && color !== 'auto' ? '#' + color : undefined,
                fontSize: sz ? sz + 'em' : '11em',
              }}
            >
              {render(r.text, start)}
            </span>
          );
        })}
        {!b.text && <br />}
      </p>
    );
  };
  return (
    <div className="mx-word">
      {s.flow.map((flow, j) =>
        flow.kind === 'paragraph' ? (
          block(flow.block)
        ) : (
          <table key={j}>
            <tbody>
              {flow.rows.map((row, k) => (
                <tr key={k}>
                  {row.map((cell, l) => {
                    const rowSpan = flow.rowSpans?.[k]?.[l];
                    if (rowSpan === 0) return null;
                    const properties = flow.cellLayout?.[k]?.[l]?.flatMap((n) => [n, ...n.children]);
                    const span = properties?.find((n) => n.name === 'gridSpan')?.attributes.val;
                    const fill = properties?.find((n) => n.name === 'shd')?.attributes.fill;
                    return (
                      <td
                        key={l}
                        rowSpan={rowSpan}
                        colSpan={Number(span) || 1}
                        style={{
                          verticalAlign:
                            properties?.find((n) => n.name === 'vAlign')?.attributes.val === 'center'
                              ? 'middle'
                              : properties?.find((n) => n.name === 'vAlign')?.attributes.val === 'bottom'
                                ? 'bottom'
                                : 'top',
                          background: fill && fill !== 'auto' ? '#' + fill : undefined,
                        }}
                      >
                        {cell.map(block)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ),
      )}
    </div>
  );
}
function Paper({ props, index, word }: { props: Props; index: number; word?: WordSection }) {
  const { d, bytes, t, highlight, selected } = props,
    pg = d.pages[index]!;
  const ref = useRef<HTMLDivElement>(null),
    [visible, show] = useState(index === 0),
    [src, image] = useState(''),
    [failed, fail] = useState(false),
    [draft, setDraft] = useState<Mask>();
  const current = useRef<Mask | undefined>(undefined);
  const drag = useRef<{ x: number; y: number; mask: Mask; mode: string } | null>(null);
  const marks = props.marks?.filter((m) => m.page === index) ?? [],
    areas = props.marks ? d.areas.filter((a) => a.page === index) : [];
  const W = pg.geometry?.width ?? 595,
    H = pg.geometry?.height ?? 745;
  useEffect(() => {
    const observer = new IntersectionObserver(([e]) => show(!!e?.isIntersecting), { rootMargin: '650px' });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (word || !visible || d.format !== 'PDF') {
      image('');
      return;
    }
    let live = true;
    image('');
    fail(false);
    renderPage(bytes, index)
      .then((s) => {
        if (live) image(s);
      })
      .catch(() => {
        if (live) {
          fail(true);
          props.error?.('verify');
        }
      });
    return () => {
      live = false;
    };
  }, [bytes, index, visible, word]);
  function text(str: string, base: number) {
    const spans = marks.filter((m) => m.start < base + str.length && m.end > base);
    const points = new Set([0, str.length]);
    for (const a of [...spans, ...(highlight?.page === index ? [highlight] : [])]) {
      points.add(clamp(a.start - base, str.length));
      points.add(clamp(a.end - base, str.length));
    }
    const offsets = [...points].sort((a, b) => a - b);
    return offsets.slice(1).map((end, j) => {
      const pos = base + offsets[j]!,
        m = spans.find((m) => m.start <= pos && pos < m.end);
      const hot = highlight?.page === index && pos >= highlight.start && pos < highlight.end;
      return (
        <span
          key={pos}
          data-offset={pos}
          className={(m ? 'mx-mark ' + m.mode : '') + (hot ? ' hot' : '')}
          onClick={(e) => {
            if (m && window.getSelection()?.isCollapsed && !props.area)
              props.select?.({ spans: [m], x: e.clientX, y: e.clientY });
          }}
        >
          {str.slice(offsets[j], end)}
        </span>
      );
    });
  }
  function selection() {
    if (!props.select || props.area) return;
    const s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount || !s.toString().trim()) return;
    const range = s.getRangeAt(0);
    function point(n: Node, i: number, last: boolean) {
      const el = n.nodeType === 3 ? n.parentElement : (n as HTMLElement);
      const item = el?.closest<HTMLElement>('[data-offset]');
      if (!item || !ref.current?.contains(item)) return -1;
      return (
        Number(item.dataset.offset) + (n.nodeType === 3 ? i : last ? (item.textContent?.length ?? 0) : 0)
      );
    }
    let start = point(range.startContainer, range.startOffset, false),
      end = point(range.endContainer, range.endOffset, true);
    const body = pageText(d, index);
    if (start < 0 || end <= start) return;
    while (start < end && /\s/.test(body[start]!)) start++;
    while (end > start && /\s/.test(body[end - 1]!)) end--;
    const r = range.getBoundingClientRect();
    if (end > start) props.select({ spans: [{ page: index, start, end }], x: r.left, y: r.bottom });
  }
  function pointer(e: React.PointerEvent) {
    const box = ref.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - box.left) / box.width), y: clamp((e.clientY - box.top) / box.height) };
  }
  function start(e: React.PointerEvent, mask?: Mask, mode = 'draw') {
    if (!props.update || (!mask && !props.area)) return;
    e.stopPropagation();
    e.preventDefault();
    const pos = pointer(e);
    const m = mask ?? { ...pos, id: uuid(), page: index, keys: [], w: 0, h: 0 };
    drag.current = { ...pos, mask: m, mode };
    current.current = m;
    props.selectArea?.(m.id);
    ref.current!.setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent) {
    const state = drag.current;
    if (!state) return;
    const { x, y } = pointer(e),
      a = state.mask;
    const m =
      state.mode === 'move'
        ? { ...a, x: clamp(a.x + x - state.x, 1 - a.w), y: clamp(a.y + y - state.y, 1 - a.h) }
        : { ...a, x: Math.min(a.x, x), y: Math.min(a.y, y), w: Math.abs(a.x - x), h: Math.abs(a.y - y) };
    current.current = m;
    setDraft(m);
  }
  function end() {
    if (!drag.current) {
      selection();
      return;
    }
    const m = current.current!;
    drag.current = null;
    setDraft(undefined);
    if (m.w < 0.003 || m.h < 0.003) return;
    try {
      props.update?.(word ? wordKeys(ref.current!, m) : { ...m, keys: pdfKeys(pg, m) });
    } catch {
      props.error?.('geometry');
    }
  }
  let offset = 0;
  const scale = props.zoom;
  const zoom = typeof scale === 'number' ? scale : 1;
  return (
    <div
      ref={ref}
      className={'mx-paper ' + (word ? 'docx' : 'pdf') + (props.area ? ' draw' : '')}
      data-page={index}
      style={{
        width: W * zoom,
        height: word ? undefined : H * zoom,
        minHeight: word ? 260 * zoom : 0,
        fontSize: zoom + 'px',
      }}
      onPointerDown={(e) => start(e)}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={() => {
        drag.current = null;
        setDraft(undefined);
      }}
      onKeyUp={(e) => {
        if (e.shiftKey || e.key === 'Shift') selection();
      }}
    >
      {word ? (
        <Word s={word} render={text} />
      ) : (
        visible && (
          <>
            {src ? (
              <img src={src} alt="" draggable={false} />
            ) : (
              <p className="mx-loading">
                {failed ? problem('verify', t) : t('Seite wird geladen …', 'Caricamento …', 'Loading page…')}
              </p>
            )}
            {props.marks &&
              pg.lines.map((s, i) => {
                const row = pg.geometry!.rows[i]!,
                  start = offset;
                offset += s.length + 1;
                const box = lineRect(row, s),
                  factor = (row.displayWidth ?? box.w) / Math.max(0.001, widthOf(s, row.font, row.size));
                return (
                  <span
                    className="mx-pdfline"
                    key={i}
                    style={{
                      left: row.x * zoom,
                      top: row.y * zoom,
                      fontFamily: cssFont(row.font),
                      fontSize: row.size * zoom,
                      fontWeight: row.font === 'Courier-Bold' ? 700 : 400,
                      transform:
                        'rotate(' + (row.angle || 0) + 'deg) translateY(-82%) scaleX(' + factor + ')',
                    }}
                  >
                    {text(s, start)}
                  </span>
                );
              })}
          </>
        )
      )}
      {[...areas.filter((a) => a.id !== draft?.id), ...(draft ? [draft] : [])].map((a) => (
        <div
          role="button"
          aria-label={t('Schwärzungsbereich', 'Area oscurata', 'Redaction area')}
          tabIndex={0}
          key={a.id}
          onFocus={() => props.selectArea?.(a.id)}
          style={css(a)}
          className={'mx-area' + (selected === a.id ? ' chosen' : '')}
          onPointerDown={(e) => start(e, a, 'move')}
        >
          <i onPointerDown={(e) => start(e, a, 'resize')} />
        </div>
      ))}
    </div>
  );
}
export function Pages(props: Props) {
  const { d, bytes, t } = props;
  const [word, set] = useState<WordDocument>(),
    [error, fail] = useState(false);
  useEffect(() => {
    let live = true;
    set(undefined);
    fail(false);
    if (d.format === 'DOCX')
      readWord(bytes)
        .then((w) => {
          if (live) set(w);
        })
        .catch(() => {
          if (live) {
            fail(true);
            props.error?.('verify');
          }
        });
    return () => {
      live = false;
    };
  }, [d.format, bytes]);
  if (error) return <p role="alert">{problem('verify', t)}</p>;
  if (d.format === 'DOCX' && !word)
    return <p>{t('Vorschau wird geladen …', 'Caricamento …', 'Loading preview…')}</p>;
  return (
    <>
      {d.pages.map((pg, i) => (
        <Paper
          key={i}
          props={props}
          index={i}
          word={pg.wordSectionId ? word?.sections.find((s) => s.id === pg.wordSectionId) : word?.sections[i]}
        />
      ))}
    </>
  );
}
