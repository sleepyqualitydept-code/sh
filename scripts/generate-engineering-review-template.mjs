import fs from 'node:fs';
import path from 'node:path';
import { parseCsv, stringifyCsv } from './lib/csv.mjs';

const root = process.cwd();
const sourcePath = path.join(root, 'artifacts/source-data-audit/engineering-review-queue.csv');
const outputPath = path.join(root, 'artifacts/source-data-audit/engineering-review-decisions-template.csv');
if (!fs.existsSync(sourcePath)) throw new Error('Engineering review queue is missing; run npm run audit:source-staging first.');
const queue = parseCsv(fs.readFileSync(sourcePath, 'utf8'));
const required = ['review_id','category','severity','source_file','source_row','subject','issue','evidence','recommended_owner','decision_status'];
if (!queue.length || required.some(key => !(key in queue[0]))) throw new Error('Engineering review queue schema is invalid.');
const headers = [...required, 'decision', 'approved_value', 'reviewer_name', 'decision_date', 'rationale', 'evidence_reference'];
const rows = queue.map(item => ({ ...item, decision: '', approved_value: '', reviewer_name: '', decision_date: '', rationale: '', evidence_reference: '' }));
fs.writeFileSync(outputPath, stringifyCsv(rows, headers));
console.log(`Generated ${path.relative(root, outputPath)} with ${rows.length} decision rows. Source queue was not modified.`);
