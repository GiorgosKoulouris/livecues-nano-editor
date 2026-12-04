// Prints the shields.io endpoint JSON for line coverage, from the summary `npm run test` writes.
import { readFileSync } from 'node:fs';

const summary = new URL('../coverage/coverage-summary.json', import.meta.url);
const { pct } = JSON.parse(readFileSync(summary, 'utf8')).total.lines;
const color = pct >= 90 ? 'brightgreen' : pct >= 75 ? 'yellow' : 'red';

console.log(
  JSON.stringify({ schemaVersion: 1, label: 'coverage', message: `${Math.floor(pct)}%`, color }),
);
