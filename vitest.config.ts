import {defineConfig} from 'vitest/config';
// Unveraenderte Alttests mit nicht lesbaren iCloud-Fixtures bleiben separat ausfuehrbar.
export const referenceTests=['src/core/detect.test.ts','src/pdf/box-redaction.test.ts','src/pdf/fake-redaction.test.ts','src/pdf/output-modes.test.ts','src/pdf/pdf-guard.test.ts','src/pdf/pipeline.integration.test.ts','src/pdf/redaction.test.ts','src/pdf/scrub.test.ts','src/pdf/occurrence.test.ts','src/pdf/page-support.test.ts','src/detect/eval.test.ts'];
export default defineConfig({test:{include:['src/**/*.test.ts','worker/**/*.test.ts'],exclude:referenceTests,testTimeout:60000}});
