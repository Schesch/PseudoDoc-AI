import { buildDesktop } from '../desktop/build.mjs';

await buildDesktop('macos', process.argv[2]);
