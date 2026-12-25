import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { processFilings } from '../src/data/processFilings.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const filingsPath = resolve(__dirname, '..', 'filings.json');

const rawText = await readFile(filingsPath, 'utf-8');
const rawDataset = JSON.parse(rawText);

const result = processFilings(rawDataset);
const { metadata, processedData } = result;

console.log('=== FILESURE DATA-PROCESSING REPORT ===');
console.log(`Company: ${metadata.company}`);
console.log(`Note: ${metadata.datasetNote}`);
console.log(`Display Unit: INR ${metadata.displayUnit}`);
console.log(
  `Records: ${metadata.processedRecordCount} raw | ${metadata.uniqueRecordCount} unique | ${metadata.duplicateRecordCount} duplicate | ${metadata.activeAccountsCount} active Accounts | ${metadata.supersededAccountsCount} superseded`
);
console.log(
  `Anomalies: ${metadata.anomalyCount} (critical=${processedData.anomalies.countsBySeverity.critical}, high=${processedData.anomalies.countsBySeverity.high}, medium=${processedData.anomalies.countsBySeverity.medium}, low=${processedData.anomalies.countsBySeverity.low})`
);

console.log('\n--- 1. DUPLICATES ---');
for (const group of processedData.duplicates.duplicateGroups) {
  console.log(
    `${group.id}: ${group.count} records | exact=${group.isExactMatch} | differing=[${group.differingFields.join(', ')}] | canonical filed=${group.canonicalFiled}`
  );
}

console.log('\n--- 2. MISSING YEARS ---');
console.log(`Covered range: ${processedData.missingYears.coveredRange.from} to ${processedData.missingYears.coveredRange.to}`);
console.log(`Missing Accounts FYs: ${processedData.missingYears.missingAccountsYears.join(', ')}`);
console.log(`Missing Annual return FYs: ${processedData.missingYears.missingAnnualReturnYears.join(', ')}`);
if (processedData.missingYears.eventsInMissingAccountsYears.length > 0) {
  console.log(
    'Events inside missing Accounts FYs:',
    processedData.missingYears.eventsInMissingAccountsYears
      .map((e) => `${e.id} (${e.form}, ${e.filedDate} -> ${e.derivedEventFinancialYear})`)
      .join('; ')
  );
}

console.log('\n--- 3. REVISED FILINGS ---');
for (const rev of processedData.revisions.revisionGroups) {
  console.log(
    `FY ${rev.financialYear}: active=${rev.activeId} (${rev.activeFiledDate}) supersedes ${rev.supersededIds.join(', ')} (${rev.originalFiledDate}, +${rev.daysBetweenOriginalAndRevision}d)`
  );
  console.log(
    `  Delta: rev=${rev.delta.revenueLakhs >= 0 ? '+' : ''}${rev.delta.revenueLakhs} L (${rev.delta.revenuePct}%), profit=${rev.delta.profitLakhs >= 0 ? '+' : ''}${rev.delta.profitLakhs} L (${rev.delta.profitPct}%), margin=${rev.delta.netMarginBps} bps`
  );
}

console.log('\n--- 4. FINANCIAL METRICS (INR Lakhs, active & as-stated) ---');
console.table(
  processedData.metrics.byYear.map((m) => ({
    FY: m.financialYear,
    Status: m.status,
    ID: m.filingId ?? '-',
    RawUnit: m.originalUnit ?? '-',
    Rev_L: m.revenueLakhs ?? 'MISSING',
    Prof_L: m.profitLakhs ?? 'MISSING',
    Margin_Pct: m.netProfitMarginPct ?? '-',
    YoY_Rev_Pct: m.yoyRevenueGrowthPct ?? (m.growthSkippedReason ?? '-'),
    YoY_Prof_Pct: m.yoyProfitGrowthPct ?? (m.profitTrendLabel ?? m.growthSkippedReason ?? '-'),
    Bridge_2Y: m.multiYearBridge ? `${m.multiYearBridge.spanYears}y CAGR ${m.multiYearBridge.revenueCagrPct}%` : '-',
    Partial: m.isPartialYear ? `${m.operatingDays}d` : 'No',
  }))
);
console.log('As-stated totals (filed years only):', processedData.metrics.summaryAsStated);

console.log('\n--- 5. DETECTED ANOMALIES ---');
for (const a of processedData.anomalies.anomalies) {
  console.log(`[${a.severity.toUpperCase()}] ${a.anomalyId} ${a.code} (${a.filingIds.join(', ')})`);
  console.log(`  ${a.title}`);
  console.log(`  ${a.description}`);
}

console.log('\n--- 6. COMPANY TIMELINE (sorted by normalized filing date) ---');
console.table(
  processedData.timeline.map((t) => ({
    Idx: t.timelineIndex,
    SrcIdx: t.sourceIndex,
    ID: t.id,
    Form: t.form,
    Status: t.status,
    FY: t.financialYear ?? (t.derivedEventFinancialYear ? `(${t.derivedEventFinancialYear}*)` : '-'),
    Normalized: t.filedDate,
    Original: t.originalDate,
    Contradictory: t.hasContradictoryDate ? 'YES' : 'No',
    Flags: t.dateFlags.map((f) => f.type).join(', ') || '-',
  }))
);
