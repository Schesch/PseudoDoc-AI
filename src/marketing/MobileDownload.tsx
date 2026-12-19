import { useSyncExternalStore } from 'react';
import { ArrowUpRight, Monitor, X } from 'lucide-react';
import type { Locale } from '../i18n/editor';
import { copy } from './copy';

const narrowTouch = '(max-width: 760px) and (pointer: coarse)';
function subscribe(onChange: () => void) {
  const media = matchMedia(narrowTouch);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export function mobileDownload() {
  // Auch im Querformat und auf iPads mit Desktop-Kennung.
  return (
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
    (matchMedia(narrowTouch).matches && !/Windows NT/i.test(navigator.userAgent))
  );
}

export function useMobileDownload() {
  // Im statischen HTML wählt zunächst CSS die passende Variante aus.
  return useSyncExternalStore<boolean | undefined>(subscribe, mobileDownload, () => undefined);
}

export function MobileDownload({ lang }: { lang: Locale }) {
  const c = copy[lang];
  return (
    <dialog
      id="desktop-download"
      aria-labelledby="desktop-title"
      aria-describedby="desktop-note"
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="notice-content">
        <div className="notice-heading">
          <Monitor size={28} aria-hidden="true" />
          <form method="dialog">
            <button aria-label={c.close}>
              <X size={21} />
            </button>
          </form>
        </div>
        <h2 id="desktop-title">{c.desktopOnly}</h2>
        <p id="desktop-note">{c.mobileInfo}</p>
        <a className="button browser-action" href={'/app/?lang=' + lang}>
          {c.try}
          <ArrowUpRight size={17} aria-hidden="true" />
        </a>
      </div>
    </dialog>
  );
}
