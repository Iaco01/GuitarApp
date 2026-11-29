// Writes the invented PDF of round15.cjs: strummed bars with NO chord names (so the chords must be recognized), a barre bar and a riff.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { demoTabText, makeTabPdf } from '../fixtures/tab-fixtures.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'test-artifacts', 'round-15');
mkdirSync(out, { recursive: true });
// the demo tab with the chord names line removed: the lines above the strum rows that hold only names
const lines = demoTabText().split('\n').filter((l) => !/^\s+(Am|G)\b/.test(l));
writeFileSync(join(out, 'unnamed.pdf'), await makeTabPdf(lines, { linesPerPage: 40 }));
console.log('written', join(out, 'unnamed.pdf'));
