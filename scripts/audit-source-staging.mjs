import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const sourceDir = path.join(root, 'supabase/seeds/source_import_staging');
const outDir = path.join(root, 'artifacts/source-data-audit');
const csvCell = (value) => '"' + String(value ?? '').replaceAll('"', '""') + '"';
const csv = (rows) => rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += char;
  }
  if (quoted) throw new Error('CSV contains an unterminated quoted field');
  if (field.length || row.length) { row.push(field.replace(/\r$/, '')); rows.push(row); }
  if (!rows.length) return [];
  const headers = rows.shift().map((value, index) => index === 0 ? value.replace(/^\uFEFF/, '').trim() : value.trim());
  if (new Set(headers).size !== headers.length) throw new Error('CSV contains duplicate headers');
  return rows.filter(values => values.some(value => value.trim() !== '')).map(values => Object.fromEntries(headers.map((header, index) => [header, (values[index] ?? '').trim()])));
}

function readCsv(file, requiredHeaders) {
  const fullPath = path.join(sourceDir, file);
  if (!fs.existsSync(fullPath)) throw new Error(`Missing source staging file: ${file}`);
  const rows = parseCsv(fs.readFileSync(fullPath, 'utf8'));
  if (!rows.length) throw new Error(`No data rows in ${file}`);
  for (const header of requiredHeaders) if (!(header in rows[0])) throw new Error(`${file}: missing required column ${header}`);
  return rows;
}

const raw = readCsv('raw_material_master_staging.csv', ['sap_material_code','old_material_code','arabic_description_candidate','arabic_name_mapping_status','old_code_duplicate_flag','base_uom']);
const bom = readCsv('model_bom_components_staging.csv', ['source_model_title','source_component_code','source_component_description','source_uom','source_quantity','sap_material_candidate','mapping_status']);
const review = readCsv('model_review_status_staging.csv', ['source_model_name','bom_material_review_status','routing_review_status','production_approval_text','import_status']);
const times = readCsv('operating_time_staging.csv', ['source_item_name','minutes_per_mattress','mapping_status']);
const modelSpecs = readCsv('model_layer_specs_staging.csv', ['source_model_name','layer_count','mattress_height_cm','spring_system']);
const construction = readCsv('product_construction_sections_staging.csv', ['model_source_name','layer_sequence','layer_description','detail_descriptions']);

const countBy = (rows, key) => rows.reduce((acc, row) => { const value = row[key] || '(blank)'; acc[value] = (acc[value] || 0) + 1; return acc; }, {});
const duplicates = (rows, key) => {
  const seen = new Set(), repeated = new Set();
  for (const row of rows) { const value = row[key]; if (!value) continue; if (seen.has(value)) repeated.add(value); else seen.add(value); }
  return [...repeated].sort();
};
const uniqueSapDuplicates = duplicates(raw, 'sap_material_code');
const duplicateOldCodes = duplicates(raw, 'old_material_code');
const bomUnmapped = bom.filter(row => row.mapping_status !== 'unique_sap_candidate');
const reviewBomOpen = review.filter(row => row.bom_material_review_status !== 'صحيح');
const reviewRoutingOpen = review.filter(row => row.routing_review_status !== 'صحيح');
const unresolvedArabic = raw.filter(row => !row.arabic_description_candidate || ['no_Arabic_source_value','ambiguous_BOM_descriptions','single_BOM_description_candidate_review'].includes(row.arabic_name_mapping_status));
const nonProductTimeRows = times.filter(row => row.mapping_status !== 'product_row');
const modelNameDuplicates = duplicates(review, 'source_model_name');
const emptyBomCodes = bom.filter(row => !row.source_component_code).length;
const malformedBomQuantities = bom.filter(row => row.source_quantity && !Number.isFinite(Number(row.source_quantity))).length;
const negativeBomQuantities = bom.filter(row => row.source_quantity && Number.isFinite(Number(row.source_quantity)) && Number(row.source_quantity) < 0).length;
const invalidTimeValues = times.filter(row => row.mapping_status === 'product_row' && row.minutes_per_mattress && (!Number.isFinite(Number(row.minutes_per_mattress)) || Number(row.minutes_per_mattress) <= 0)).length;

// Deterministic review queue: export unresolved decisions without changing source rows.
const reviewQueue = [];
const addIssue = (category, severity, sourceFile, sourceRow, subject, issue, evidence, recommendedOwner) => {
  reviewQueue.push({ review_id: `${category}-${String(sourceRow || 'NA').replace(/[^A-Za-z0-9_-]/g, '_')}-${reviewQueue.length + 1}`, category, severity, source_file: sourceFile, source_row: sourceRow ?? '', subject: subject ?? '', issue, evidence: evidence ?? '', recommended_owner: recommendedOwner, decision_status: 'OPEN' });
};
for (const row of bom) {
  if (row.mapping_status !== 'unique_sap_candidate') addIssue('BOM_MATERIAL_MAPPING', 'BLOCKER', 'model_bom_components_staging.csv', row.source_row, row.source_model_title, 'لا يوجد ربط SAP فريد ومعتمد للمكون', `${row.source_component_code} | ${row.source_component_description} | ${row.source_uom} | ${row.source_quantity}`, 'Engineering + Master Data');
  if (Number.isFinite(Number(row.source_quantity)) && Number(row.source_quantity) < 0) addIssue('BOM_NEGATIVE_QUANTITY', 'BLOCKER', 'model_bom_components_staging.csv', row.source_row, row.source_model_title, 'كمية سالبة تحتاج قرارًا هندسيًا موثقًا', `${row.source_component_code} | ${row.source_quantity} ${row.source_uom}`, 'Engineering Manager');
}
for (const row of review) {
  if (row.bom_material_review_status !== 'صحيح') addIssue('MODEL_BOM_REVIEW', 'BLOCKER', 'model_review_status_staging.csv', row.source_row, row.source_model_name, 'مراجعة BOM غير مغلقة', row.bom_material_review_status, 'Engineering Manager');
  if (row.routing_review_status !== 'صحيح') addIssue('MODEL_ROUTING_REVIEW', 'BLOCKER', 'model_review_status_staging.csv', row.source_row, row.source_model_name, 'مراجعة Routing غير مغلقة', row.routing_review_status, 'Production Engineering');
}
for (const row of raw) {
  if (!row.arabic_description_candidate || ['no_Arabic_source_value','ambiguous_BOM_descriptions','single_BOM_description_candidate_review'].includes(row.arabic_name_mapping_status)) addIssue('RAW_MATERIAL_ARABIC_NAME', 'REVIEW', 'raw_material_master_staging.csv', row.sap_material_code, row.sap_material_code, 'اسم عربي يحتاج مراجعة مصدرية', `${row.source_english_description} | ${row.arabic_description_candidate} | ${row.arabic_name_mapping_status}`, 'Master Data');
  if (duplicateOldCodes.includes(row.old_material_code)) addIssue('DUPLICATE_OLD_MATERIAL_CODE', 'BLOCKER', 'raw_material_master_staging.csv', row.sap_material_code, row.old_material_code, 'كود قديم مكرر ولا يصلح كمفتاح فريد', `SAP=${row.sap_material_code} | old=${row.old_material_code}`, 'Master Data');
}
for (const row of times) if (row.mapping_status !== 'product_row') addIssue('OPERATING_TIME_MAPPING', 'BLOCKER', 'operating_time_staging.csv', row.source_row, row.source_item_name, 'صف إجمالي أو غير مسند؛ يمنع توزيعه على موديل أو قسم', `${row.mapping_status} | ${row.minutes_per_mattress}`, 'Industrial Engineering');

const report = {
  generatedAt: new Date().toISOString(),
  status: 'STRUCTURE_VALID_SOURCE_APPROVAL_BLOCKED',
  sourceFiles: {
    rawMaterials: { rows: raw.length, sapCodeDuplicates: uniqueSapDuplicates, duplicateOldCodes, arabicMappingStatuses: countBy(raw, 'arabic_name_mapping_status'), unresolvedArabicRows: unresolvedArabic.length },
    bomComponents: { rows: bom.length, mappingStatuses: countBy(bom, 'mapping_status'), unmappedRows: bomUnmapped.length, missingComponentCodes: emptyBomCodes, malformedQuantities: malformedBomQuantities, negativeQuantitiesRequireEngineeringReview: negativeBomQuantities },
    modelReview: { rows: review.length, bomOpenRows: reviewBomOpen.length, routingOpenRows: reviewRoutingOpen.length, duplicateModelNames: modelNameDuplicates, importStatuses: countBy(review, 'import_status') },
    operatingTimes: { rows: times.length, mappingStatuses: countBy(times, 'mapping_status'), nonProductRows: nonProductTimeRows.length, invalidProductTimes: invalidTimeValues },
    modelLayerSpecs: { rows: modelSpecs.length },
    constructionSections: { rows: construction.length }
  },
  approvalBlockers: [
    `${bomUnmapped.length} BOM component rows have no unique SAP material mapping`,
    `${negativeBomQuantities} BOM component rows have negative quantities and require engineering disposition`,
    `${reviewBomOpen.length} models have BOM review status other than صحيح`,
    `${reviewRoutingOpen.length} models have Routing review status other than صحيح`,
    `${unresolvedArabic.length} raw materials require Arabic description review`,
    `${duplicateOldCodes.length} old material codes are duplicated and cannot be treated as unique keys`,
    `${nonProductTimeRows.length} operating-time rows are aggregate/unassigned and must not be imported as models`,
    'CAD construction sections are source descriptions, not approved CAD layers',
    'Source files remain staging-only; no operational master records are inserted or approved by this audit'
  ],
  safeguards: {
    operationalSeedPerformed: false,
    engineeringApprovalPerformed: false,
    sourceRowsModified: false,
    oldMaterialCodeUsedAsUniqueKey: false,
    aggregateOperatingTimeDistributedAcrossDepartments: false,
    constructionSectionsPromotedToCadLayers: false
  }
};

if (uniqueSapDuplicates.length || emptyBomCodes || malformedBomQuantities || invalidTimeValues || modelNameDuplicates.length) {
  report.status = 'STRUCTURE_INVALID';
}
fs.mkdirSync(outDir, { recursive: true });
const queueHeaders = ['review_id','category','severity','source_file','source_row','subject','issue','evidence','recommended_owner','decision_status'];
fs.writeFileSync(path.join(outDir, 'engineering-review-queue.csv'), csv([queueHeaders, ...reviewQueue.map(item => queueHeaders.map(key => item[key]))]));
const decisionHeaders = [...queueHeaders, 'decision', 'approved_value', 'reviewer_name', 'decision_date', 'rationale', 'evidence_reference'];
fs.writeFileSync(path.join(outDir, 'engineering-review-decisions-template.csv'), csv([decisionHeaders, ...reviewQueue.map(item => [...queueHeaders.map(key => item[key]), '', '', '', '', '', ''])]));
report.reviewQueue = { rows: reviewQueue.length, categories: countBy(reviewQueue, 'category'), file: 'artifacts/source-data-audit/engineering-review-queue.csv', sourceRowsModified: false };
fs.writeFileSync(path.join(outDir, 'source-data-audit.json'), JSON.stringify(report, null, 2) + '\n');
const md = [
  '# Sleepee — Source Staging Audit', '',
  `- Generated: ${report.generatedAt}`,
  `- Status: **${report.status}**`,
  '',
  '| Source | Rows |', '|---|---:|',
  `| Raw material master | ${raw.length} |`,
  `| BOM components | ${bom.length} |`,
  `| Model review register | ${review.length} |`,
  `| Operating times | ${times.length} |`,
  `| Model layer specifications | ${modelSpecs.length} |`,
  `| Construction sections | ${construction.length} |`,
  '', `- Engineering review queue: **${reviewQueue.length} open decisions** (CSV export)`, '', '## Approval blockers', ...report.approvalBlockers.map(item => `- ${item}`),
  '', '## Guardrails', ...Object.entries(report.safeguards).map(([key, value]) => `- ${key}: ${value ? 'YES' : 'NO'}`),
  '', 'This audit validates staging integrity only. It does not approve engineering masters or write to Supabase.'
].join('\n');
fs.writeFileSync(path.join(outDir, 'source-data-audit.md'), md + '\n');
console.log(JSON.stringify({ status: report.status, sourceFiles: report.sourceFiles, report: 'artifacts/source-data-audit/source-data-audit.md' }, null, 2));
if (report.status === 'STRUCTURE_INVALID') process.exit(1);
