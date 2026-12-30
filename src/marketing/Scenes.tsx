import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Clipboard, FileText, MousePointer2, Pause, Play } from 'lucide-react';
import type { Locale } from '../i18n/editor';
import { copy } from './copy';

function useScene() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [stage, setStage] = useState(0);
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      setPlaying(!motion.matches);
      if (motion.matches) setStage(1);
    };
    update();
    motion.addEventListener('change', update);
    const observer = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting), {
      threshold: 0.25,
    });
    observer.observe(ref.current!);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', update);
    };
  }, []);
  useEffect(() => {
    if (!visible || !playing) return;
    const id = setTimeout(() => setStage((stage + 1) % 3), stage === 2 ? 4300 : 3200);
    return () => clearTimeout(id);
  }, [visible, playing, stage]);
  return {
    ref,
    stage,
    playing,
    select: (i: number, play = false) => {
      setStage(i);
      setPlaying(play);
    },
  };
}

function Timeline({
  lang,
  animation,
  workflow = false,
}: {
  lang: Locale;
  animation: ReturnType<typeof useScene>;
  workflow?: boolean;
}) {
  const c = copy[lang],
    { playing, stage, select } = animation;
  return (
    <div className={workflow ? 'step-tabs' : 'timeline'}>
      {(workflow ? c.steps : c.stages).map((label, i) => (
        <button key={i} aria-pressed={i === stage} onClick={() => select(i)}>
          {workflow && i + 1 + '. '}
          {label}
        </button>
      ))}
      <button aria-label={playing ? c.pause : c.play} onClick={() => select(stage, !playing)}>
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
    </div>
  );
}

export function RedactionArt({ lang }: { lang: Locale }) {
  const c = copy[lang],
    animation = useScene(),
    { stage } = animation;
  return (
    <div className="art" ref={animation.ref} data-playing={animation.playing}>
      <div className={`paper-stack phase-${stage}`} aria-hidden="true">
        <div className="sheet">
          <div className="letterhead">
            <svg width="35" height="28" viewBox="0 0 35 28" fill="currentColor">
              <path d="M0 26 15 1h7L7 26zm11 0L23 6l4 6-8 14zm11 0 7-11 6 11z" />
            </svg>
            ALPINFORM<span>PDF</span>
          </div>
          <strong>{c.art[0]}</strong>
          <div className="rules">
            <i />
            <i />
          </div>
          {['Faltbogen GmbH', '39012 Merano', 'Nora Testini', '01.01.2027'].map((value, i) => (
            <div key={i} className="field">
              {c.art[i + 1]}
              <mark>{value}</mark>
            </div>
          ))}
          <div className="rules">
            <i />
            <i />
            <i />
          </div>
          <div className="folio">
            {c.art[5]}
            <span>01</span>
          </div>
        </div>
      </div>

      <Timeline lang={lang} animation={animation} />
    </div>
  );
}

export function Workflow({ lang }: { lang: Locale }) {
  const c = copy[lang],
    animation = useScene();
  const [win, setWin] = useState(false);
  useEffect(() => setWin(/Windows/i.test(navigator.userAgent)), []);
  return (
    <section className="workflow wrap block" id="workflow">
      <div>
        <h2>{c.workflow}</h2>
        <p className="lead">{c.workflowIntro}</p>
        <div className="switch" role="group" aria-label={c.platform}>
          {['macOS', 'Windows'].map((os, i) => (
            <button
              key={os}
              aria-pressed={win === !!i}
              onClick={() => {
                setWin(!!i);
                animation.select(0, animation.playing);
              }}
            >
              {os}
            </button>
          ))}
        </div>
      </div>
      <div className="walk" ref={animation.ref}>
        <div className={'window ' + (win ? 'windows' : 'mac')}>
          <div className="window-title">
            {animation.stage === 2 ? 'PseudoDoc' : win ? 'Explorer' : 'Finder'}
          </div>
          <div className="scene" data-step={animation.stage}>
            {animation.stage < 2 && (
              <div className="file">
                <FileText size={54} strokeWidth={1.2} />
                {animation.stage === 0 && <MousePointer2 className="pointer" size={26} fill="currentColor" />}
                {c.demoFile}
              </div>
            )}
            {animation.stage === 1 && (
              <div className="context">
                <span>
                  {win ? 'PseudoDoc' : c.services}
                  <ChevronRight size={14} />
                </span>
                <span>{c.redact}</span>
                <span className="chosen">
                  {c.alias}
                  <MousePointer2 className="pointer" size={24} fill="currentColor" />
                </span>
                <span>
                  <Clipboard size={15} />
                  {c.copy}
                </span>
              </div>
            )}
            {animation.stage === 2 && (
              <div className="draft">
                <strong>
                  <FileText size={17} /> {c.outputFile}
                </strong>
                {c.clauses.map((line) => (
                  <p key={line}>
                    {line.split(/(\[[^\]]+\])/).map((part, i) =>
                      i % 2 ? (
                        <span key={i} className="alias">
                          {part}
                        </span>
                      ) : (
                        part
                      ),
                    )}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
        <Timeline lang={lang} animation={animation} workflow />
      </div>
    </section>
  );
}
