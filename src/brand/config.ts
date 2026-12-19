/** Website und geprüfte öffentliche Verweise. */
export const brand = {
  name: 'PseudoDoc',
  community: 'Community',
  slug: 'pseudodoc',
  domain: 'pseudodoc.org',
  publicOrigin: 'https://pseudodoc.org',
  domainStatus: 'active',
  domainCheckedAt: '2026-12-19' as string | null,
  contactUrl: 'https://alexlaimer.com/de/kontakt',
  providerUrl: 'https://alexlaimer.com',
  provider: 'Alex Laimer',
  personalMedia: false,
  sourceUrl: null as string | null,
  modelUrl: null as string | null,
  /** Nur für statische HTML-Metadaten; die maßgeblichen Tokens stehen in src/brand/tokens.css. */
  colors: {
    ink: '#161923',
  },
} as const;

export type BrandLanguage = 'de' | 'it' | 'en';

export function contactUrl(_language: BrandLanguage): string {
  return brand.contactUrl;
}
