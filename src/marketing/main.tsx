import { hydrateRoot } from 'react-dom/client';
import { kinds } from './routes';
import { Landing } from './Landing';
import type { Locale } from '../i18n/editor';
const [, segment, route] = location.pathname.split('/');
const lang: Locale = segment === 'it' || segment === 'en' ? segment : 'de';
const kind = kinds.find((k) => k === route) ?? 'home';
hydrateRoot(document.getElementById('root')!, <Landing lang={lang} kind={kind} />);
