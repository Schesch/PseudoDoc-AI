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
  sourceUrl: 'https://github.com/Schesch/PseudoDoc-AI' as string | null,
  modelUrl: 'https://huggingface.co/Sesch/PseudoDoc-AI' as string | null,
  /** Nur für statische HTML-Metadaten; die maßgeblichen Tokens stehen in src/brand/tokens.css. */
  colors: {
    ink: '#161923',
  },
} as const;

export type BrandLanguage = 'de' | 'it' | 'en';

export function contactUrl(_language: BrandLanguage): string {
  return brand.contactUrl;
}

// Nur nach Prüfung des öffentlichen Downloads bzw. der Store-Installation aktivieren.
export const desktopRelease = {
  tag: 'v0.3.0-alpha.3',
  macFile: 'PseudoDoc-0.3.0-alpha.3-macOS-arm64.dmg',
  macSha256: '0b85d7b6b97e2cb8e893c08b58c73100dd4424ca6b593a9a5c41183a91b59f90' as string | null,
  windowsPublished: false,
};
