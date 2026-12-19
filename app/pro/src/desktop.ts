/** Nur die Desktop-Builds erhalten die isolierte Schnittstelle zum Hauptprozess. */
export const desktop = process.env.PSEUDODOC_DESKTOP === '1';

export const macDesktop = process.env.PSEUDODOC_PLATFORM === 'macos';

declare global {
  interface Window {
    pseudodoc?: {
      seal: () => Promise<boolean>;
      save: (name: string, bytes: Uint8Array) => Promise<'saved' | 'cancelled' | 'failed'>;
    };
  }
}

export class SaveError extends Error {}
