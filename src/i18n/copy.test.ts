import {expect,it} from 'vitest';
import {readFileSync,readdirSync} from 'node:fs';

// Erfasst alle Sprachmodule einschließlich neu hinzugefügter Schlüssel und Seitentitel.
it('verwendet in der Oberflächensprache keine Gedankenstriche als Satzzeichen',()=>{
 const files=[...readdirSync('src/i18n').filter(n=>n.endsWith('.ts')&&!n.endsWith('.test.ts')).map(n=>'src/i18n/'+n),
  'src/marketing/copy.ts','src/marketing/demo-copy.ts','src/marketing/pages.ts','src/marketing/notices.ts','scripts/render-pages.tsx'];
 for(const file of files)expect(readFileSync(file,'utf8'),file).not.toMatch(/ [–—-] /u);
});

it('verwendet den senkrechten Strich als Trennzeichen', () => {
  for (const file of ['src/marketing/copy.ts', 'src/marketing/pages.ts', 'src/i18n/ux.ts'])
    expect(readFileSync(file, 'utf8'), file).not.toContain(' · ');
});
