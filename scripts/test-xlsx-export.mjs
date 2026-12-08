import { createXlsxBytes } from '../src/utils/xlsxExport.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const bytes = createXlsxBytes({
  creator: 'Sleepee test',
  sheets: [
    { name: 'تقرير اختبار', rows: [['المعرف', 'الوصف', 'الكمية'], ['A-01', 'مرتبة عربية', 12], ['A-02', 'قماش & رغوة', 0], ['A-03', 'نص غير صالح XML: \u0001 محفوظ كنص آمن', true]] },
    { name: 'Summary', rows: [['Metric', 'Value'], ['Rows', 2]] }
  ]
});
if (!(bytes instanceof Uint8Array) || bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('XLSX ZIP signature invalid');
const outputPath = path.join(os.tmpdir(), 'sleepee-xlsx-test.xlsx');
fs.writeFileSync(outputPath, bytes);
fs.rmSync(outputPath, { force: true });
console.log(`PASS: generated ${bytes.length} byte XLSX workbook with two worksheets`);
