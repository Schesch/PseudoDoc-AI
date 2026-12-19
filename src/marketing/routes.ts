export const kinds = ['home', 'download', 'docs', 'privacy', 'provider', 'licenses'] as const;
export type PageKind = (typeof kinds)[number];
export const pagePath = (lang: string, kind: PageKind) =>
  '/' + lang + '/' + (kind === 'home' ? '' : kind + '/');
