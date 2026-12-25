import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  deriveFinancialYearFromDate,
  diffDays,
  parseFilingDate,
  parseFinancialYear,
} from '../src/data/dateUtils.js';
import {
  calculateFinancialMetrics,
  detectAnomalies,
  detectDuplicates,
  generateCompanyTimeline,
  handleRevisedFilings,
  identifyMissingYears,
  normalizeFinancialData,
  processFilings,
} from '../src/data/processFilings.js';
import { convertToInr, formatLakhs, inrToLakhs } from '../src/data/unitUtils.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const filingsPath = resolve(__dirname, '..', 'filings.json');
const actualRawText = await readFile(filingsPath, 'utf-8');
const actualDataset = JSON.parse(actualRawText);

describe('dateUtils', () => {
  it('parses ISO and DD/MM/YYYY dates strictly', () => {
    const iso = parseFilingDate('2019-10-29');
    assert.equal(iso.isValid, true);
    assert.equal(iso.isNonIso, false);
    assert.equal(iso.isoDate, '2019-10-29');

    const dmy = parseFilingDate('29/10/2019');
    assert.equal(dmy.isValid, true);
    assert.equal(dmy.isNonIso, true);
    assert.equal(dmy.isAmbiguous, false);
    assert.equal(dmy.isoDate, '2019-10-29');

    const ambiguous = parseFilingDate('05/06/2019');
    assert.equal(ambiguous.isValid, true);
    assert.equal(ambiguous.isAmbiguous, true);
  });

  it('rejects invalid calendar dates and unsupported formats', () => {
    assert.equal(parseFilingDate('2021-02-30').isValid, false);
    assert.equal(parseFilingDate('31/04/2020').isValid, false);
    assert.equal(parseFilingDate('29/02/2019').isValid, false);
    assert.equal(parseFilingDate('29/02/2020').isValid, true);
    assert.equal(parseFilingDate('2019-13-01').isValid, false);
    assert.equal(parseFilingDate('Oct 29, 2019').isValid, false);
    assert.equal(parseFilingDate('').isValid, false);
    assert.equal(parseFilingDate(null).isValid, false);
  });

  it('computes day differences and Indian FY helpers accurately', () => {
    assert.equal(diffDays('2020-01-20', '2019-06-30'), -204);
    assert.equal(diffDays('2022-10-27', '2022-12-15'), 49);
    assert.equal(deriveFinancialYearFromDate('2019-02-15'), '2018-19');
    assert.equal(deriveFinancialYearFromDate('2020-12-02'), '2020-21');
    assert.equal(parseFinancialYear('2020-25'), null);
    assert.equal(parseFinancialYear('2020-21').startYear, 2020);
  });
});

describe('unitUtils', () => {
  it('converts rupees, lakhs, and crores into exact INR without float drift', () => {
    assert.equal(convertToInr(1840000, 'rupees').inr, 1_840_000);
    assert.equal(convertToInr(19.99, 'lakhs').inr, 1_999_000);
    assert.equal(convertToInr(6.38, 'crores').inr, 63_800_000);
    assert.equal(convertToInr(-22.6, 'lakhs').inr, -2_260_000);
    assert.equal(inrToLakhs(63_800_000), 638);
    assert.equal(formatLakhs(1124.6), '₹1,124.60 L');
    assert.equal(formatLakhs(-22.6), '-₹22.60 L');
  });

  it('reports invalid units and non-numeric values cleanly', () => {
    assert.equal(convertToInr(10, 'millions').isValid, false);
    assert.equal(convertToInr(10, '').isValid, false);
    assert.equal(convertToInr('10', 'lakhs').isValid, false);
    assert.equal(convertToInr(NaN, 'lakhs').isValid, false);
  });
});

describe('processFilings on actual filings.json', () => {
  const result = processFilings(actualDataset);
  const { originalData, processedData, metadata } = result;

  it('does not mutate input dataset and separates original from processed data', () => {
    const beforeSnapshot = JSON.stringify(actualDataset);
    assert.equal(Object.isFrozen(originalData), true);
    assert.equal(Object.isFrozen(originalData.filings), true);
    assert.notEqual(originalData.filings, processedData.normalizedRecords);
    assert.equal(beforeSnapshot, JSON.stringify(actualDataset));
    assert.equal(metadata.processedRecordCount, 19);
    assert.equal(metadata.uniqueRecordCount, 18);
  });

  it('normalizes rupees, lakhs, crores into INR and ₹ Lakhs while preserving raw values', () => {
    const s1014 = processedData.normalizedRecords.find((r) => r.id === 'S1014');
    assert.equal(s1014.originalUnit, 'rupees');
    assert.equal(s1014.originalRevenue, 1840000);
    assert.equal(s1014.revenueInr, 1_840_000);
    assert.equal(s1014.revenueLakhs, 18.4);
    assert.equal(s1014.profitInr, -310_000);
    assert.equal(s1014.profitLakhs, -3.1);

    const s1204 = processedData.normalizedRecords.find((r) => r.id === 'S1204');
    assert.equal(s1204.originalUnit, 'crores');
    assert.equal(s1204.originalRevenue, 6.38);
    assert.equal(s1204.revenueInr, 63_800_000);
    assert.equal(s1204.revenueLakhs, 638);
    assert.equal(s1204.profitInr, 5_400_000);
    assert.equal(s1204.profitLakhs, 54);

    // S1239 must NOT be silently corrected from lakhs to crores
    const s1239 = processedData.normalizedRecords.find((r) => r.id === 'S1239');
    assert.equal(s1239.originalUnit, 'lakhs');
    assert.equal(s1239.revenueInr, 891_000);
    assert.equal(s1239.revenueLakhs, 8.91);
  });

  it('detects duplicate S1081 and keeps only ISO-formatted canonical record active', () => {
    assert.equal(processedData.duplicates.duplicateCount, 1);
    assert.equal(processedData.duplicates.duplicateGroups[0].id, 'S1081');
    assert.equal(processedData.duplicates.duplicateGroups[0].isExactMatch, true);
    assert.equal(processedData.duplicates.duplicateGroups[0].canonicalFiled, '2019-10-29');

    const active2018 = processedData.activeAccounts.filter((a) => a.financialYear === '2018-19');
    assert.equal(active2018.length, 1);
    assert.equal(active2018[0].revenueLakhs, 214.7);
  });

  it('identifies missing FY 2020-21 as null (never zero) and missing Annual return FYs', () => {
    assert.deepEqual(processedData.missingYears.missingAccountsYears, ['2020-21']);
    assert.deepEqual(processedData.missingYears.missingAnnualReturnYears, [
      '2018-19',
      '2019-20',
      '2020-21',
      '2021-22',
      '2023-24',
      '2024-25',
    ]);
    const fy2020 = processedData.metrics.byYear.find((m) => m.financialYear === '2020-21');
    assert.equal(fy2020.status, 'missing');
    assert.equal(fy2020.revenueLakhs, null);
    assert.equal(fy2020.profitLakhs, null);
    assert.equal(processedData.missingYears.eventsInMissingAccountsYears.length, 2);
  });

  it('uses S1171 as active 2021-22 filing and preserves S1166 as superseded history', () => {
    const active2021 = processedData.activeAccounts.filter((a) => a.financialYear === '2021-22');
    assert.equal(active2021.length, 1);
    assert.equal(active2021[0].id, 'S1171');
    assert.equal(active2021[0].revenueLakhs, 412.9);
    assert.equal(active2021[0].profitLakhs, 29.8);

    const hist2021 = processedData.historicalAccounts.filter((a) => a.financialYear === '2021-22');
    assert.equal(hist2021.length, 1);
    assert.equal(hist2021[0].id, 'S1166');
    assert.equal(hist2021[0].status, 'superseded');
    assert.equal(hist2021[0].supersededById, 'S1171');

    const revGroup = processedData.revisions.revisionGroups[0];
    assert.equal(revGroup.delta.revenueLakhs, 10);
    assert.equal(revGroup.delta.profitLakhs, -1.7);
    assert.equal(revGroup.daysBetweenOriginalAndRevision, 49);
  });

  it('calculates growth, margins, turnaround labels, and avoids misleading YoY across missing 2020-21', () => {
    const byFy = Object.fromEntries(processedData.metrics.byYear.map((m) => [m.financialYear, m]));

    // 2016-17 partial year
    assert.equal(byFy['2016-17'].isPartialYear, true);
    assert.equal(byFy['2016-17'].operatingDays, 264);
    assert.equal(byFy['2016-17'].netProfitMarginPct, -16.85);

    // 2017-18 turnaround from loss avoids misleading negative profit %
    assert.equal(byFy['2017-18'].yoyRevenueGrowthPct, 423.91);
    assert.equal(byFy['2017-18'].yoyProfitGrowthPct, null);
    assert.equal(byFy['2017-18'].profitTrendLabel, 'turned_profitable');

    // 2019-20 loss swing
    assert.equal(byFy['2019-20'].yoyRevenueGrowthPct, -7.64);
    assert.equal(byFy['2019-20'].yoyProfitGrowthPct, -224.18);
    assert.equal(byFy['2019-20'].profitTrendLabel, 'turned_loss');

    // 2021-22 must NOT compute fake 1-year YoY across missing 2020-21
    assert.equal(byFy['2021-22'].yoyRevenueGrowthPct, null);
    assert.equal(byFy['2021-22'].growthSkippedReason, 'missing_previous_fy');
    assert.equal(byFy['2021-22'].multiYearBridge.spanYears, 2);
    assert.equal(byFy['2021-22'].multiYearBridge.revenueCagrPct, 44.3);

    // 2022-23
    assert.equal(byFy['2022-23'].yoyRevenueGrowthPct, 54.52);
    assert.equal(byFy['2022-23'].yoyProfitGrowthPct, 81.21);
    assert.equal(byFy['2022-23'].netProfitMarginPct, 8.46);

    // 2023-24 as stated
    assert.equal(byFy['2023-24'].yoyRevenueGrowthPct, -98.6);
    assert.equal(byFy['2023-24'].netProfitMarginPct, 8.64);

    // 2024-25 as stated
    assert.equal(byFy['2024-25'].yoyRevenueGrowthPct, 12521.77);
    assert.equal(byFy['2024-25'].netProfitMarginPct, 9.1);
  });

  it('detects S1239 unit mismatch, S1102/S1190 loan inversion, late S1129, and out-of-order filings', () => {
    const codes = new Set(processedData.anomalies.anomalies.map((a) => a.code));
    assert.equal(codes.has('POSSIBLE_UNIT_MISMATCH'), true);
    assert.equal(codes.has('LOAN_REPAID_BEFORE_REGISTERED'), true);
    assert.equal(codes.has('LATE_ACCOUNTS_FILING'), true);
    assert.equal(codes.has('OUT_OF_ORDER_SOURCE_ARRAY'), true);
    assert.equal(codes.has('NON_ISO_DATE_FORMAT'), true);
    assert.equal(codes.has('DUPLICATE_FILING_ID'), true);
    assert.equal(codes.has('MISSING_ACCOUNTS_FY'), true);
    assert.equal(codes.has('REVISED_ACCOUNTS_FILING'), true);

    const unitAnomaly = processedData.anomalies.anomalies.find((a) => a.code === 'POSSIBLE_UNIT_MISMATCH');
    assert.equal(unitAnomaly.severity, 'critical');
    assert.equal(unitAnomaly.autoCorrected, false);
    assert.deepEqual(unitAnomaly.filingIds, ['S1204', 'S1239', 'S1266']);

    const loanAnomaly = processedData.anomalies.anomalies.find((a) => a.code === 'LOAN_REPAID_BEFORE_REGISTERED');
    assert.equal(loanAnomaly.severity, 'critical');
    assert.equal(loanAnomaly.autoCorrected, false);
    assert.deepEqual(loanAnomaly.filingIds, ['S1102', 'S1190']);
    assert.equal(loanAnomaly.evidence.signedDaysBetween, -204);

    const lateAnomaly = processedData.anomalies.anomalies.find((a) => a.code === 'LATE_ACCOUNTS_FILING');
    assert.deepEqual(lateAnomaly.filingIds, ['S1129']);
    assert.equal(lateAnomaly.evidence.daysAfterFyEnd, 287);
  });

  it('builds a chronologically sorted timeline preserving original dates and flagging S1190', () => {
    const tl = processedData.timeline;
    assert.equal(tl.length, 18); // duplicate excluded by default

    for (let i = 1; i < tl.length; i += 1) {
      assert.equal(tl[i].filedDate >= tl[i - 1].filedDate, true);
    }

    const s1190 = tl.find((t) => t.id === 'S1190');
    assert.equal(s1190.originalDate, '2019-06-30');
    assert.equal(s1190.hasContradictoryDate, true);
    assert.equal(s1190.isOutOfSourceOrder, true);

    const s1081 = tl.find((t) => t.id === 'S1081');
    assert.equal(s1081.filedDate, '2019-10-29');
    assert.equal(s1081.originalDate, '2019-10-29');

    // Including duplicates reveals the preserved non-ISO original date string
    const tlWithDups = generateCompanyTimeline(processedData.normalizedRecords, { includeDuplicates: true });
    assert.equal(tlWithDups.length, 19);
    const s1081Dup = tlWithDups.find((t) => t.id === 'S1081' && t.status === 'duplicate');
    assert.equal(s1081Dup.originalDate, '29/10/2019');
    assert.equal(s1081Dup.dateFlags.some((f) => f.type === 'NON_ISO_DATE_FORMAT'), true);

    // Same-day director swap tie-breaker: left before joined
    const idxLeft = tl.findIndex((t) => t.id === 'S1130');
    const idxJoined = tl.findIndex((t) => t.id === 'S1131');
    assert.equal(idxJoined, idxLeft + 1);
  });
});

describe('edge cases', () => {
  it('throws on malformed dataset input', () => {
    assert.throws(() => processFilings(null), TypeError);
    assert.throws(() => processFilings({}), TypeError);
    assert.throws(() => normalizeFinancialData({ filings: 'bad' }), TypeError);
  });

  it('handles an empty filings array cleanly', () => {
    const res = processFilings({ company: 'Empty Co', filings: [] });
    assert.equal(res.metadata.processedRecordCount, 0);
    assert.deepEqual(res.processedData.missingYears.missingAccountsYears, []);
    assert.deepEqual(res.processedData.metrics.byYear, []);
    assert.deepEqual(res.processedData.timeline, []);
    assert.equal(res.processedData.anomalies.totalAnomalies, 0);
  });

  it('flags conflicting duplicates instead of silently discarding differences', () => {
    const norm = normalizeFinancialData({
      company: 'Conflict Co',
      filings: [
        { id: 'C1', form: 'Accounts', filed: '2023-10-20', financial_year: '2022-23', unit: 'lakhs', revenue: 100, profit: 10 },
        { id: 'C1', form: 'Accounts', filed: '2023-10-20', financial_year: '2022-23', unit: 'lakhs', revenue: 150, profit: 15 },
      ],
    });
    const dups = detectDuplicates(norm.normalizedRecords);
    assert.equal(dups.hasConflictingDuplicates, true);
    assert.equal(dups.duplicateGroups[0].isExactMatch, false);
    assert.deepEqual(dups.duplicateGroups[0].differingFields, ['revenue', 'profit']);

    const anom = detectAnomalies({ normalizedRecords: dups.records, duplicates: dups });
    const conflictAnom = anom.anomalies.find((a) => a.code === 'CONFLICTING_DUPLICATE_ID');
    assert.equal(conflictAnom.severity, 'critical');
  });

  it('handles zero revenue and zero prior profit without Infinity or NaN', () => {
    const norm = normalizeFinancialData({
      company: 'Zero Co',
      filings: [
        { id: 'Z1', form: 'Accounts', filed: '2022-10-20', financial_year: '2021-22', unit: 'lakhs', revenue: 0, profit: 0 },
        { id: 'Z2', form: 'Accounts', filed: '2023-10-20', financial_year: '2022-23', unit: 'lakhs', revenue: 50, profit: 5 },
      ],
    });
    const dups = detectDuplicates(norm.normalizedRecords);
    const miss = identifyMissingYears(dups.records);
    const revs = handleRevisedFilings(dups.records);
    const metrics = calculateFinancialMetrics(revs.activeAccounts, miss);

    assert.equal(metrics.byYear[0].netProfitMarginPct, null);
    assert.equal(metrics.byYear[1].yoyRevenueGrowthPct, null);
    assert.equal(metrics.byYear[1].yoyProfitGrowthPct, null);
    assert.equal(metrics.byYear[1].profitTrendLabel, 'turned_profitable');
  });

  it('flags invalid filing dates and sorts them to the end of timeline without crashing', () => {
    const norm = normalizeFinancialData({
      company: 'Bad Date Co',
      filings: [
        { id: 'B1', form: 'Accounts', filed: '2023-02-30', financial_year: '2021-22', unit: 'lakhs', revenue: 20, profit: 2 },
        { id: 'B2', form: 'Accounts', filed: '2023-10-20', financial_year: '2022-23', unit: 'lakhs', revenue: 30, profit: 3 },
      ],
    });
    assert.equal(norm.conversionIssues.length, 1);
    const tl = generateCompanyTimeline(norm.normalizedRecords);
    assert.equal(tl[0].id, 'B2');
    assert.equal(tl[1].id, 'B1');
    assert.equal(tl[1].dateFlags.some((f) => f.type === 'INVALID_DATE'), true);
  });

  it('produces zero critical anomalies for a clean synthetic dataset', () => {
    const clean = processFilings({
      company: 'Clean Packaging Pvt Ltd',
      filings: [
        { id: 'K1', form: 'Accounts', filed: '2022-10-25', financial_year: '2021-22', unit: 'lakhs', revenue: 200, profit: 20 },
        { id: 'K2', form: 'Annual return', filed: '2022-11-24', financial_year: '2021-22', shareholders: 2 },
        { id: 'K3', form: 'Accounts', filed: '2023-10-26', financial_year: '2022-23', unit: 'crores', revenue: 2.5, profit: 0.25 },
        { id: 'K4', form: 'Annual return', filed: '2023-11-25', financial_year: '2022-23', shareholders: 2 },
      ],
    });
    assert.equal(clean.processedData.anomalies.countsBySeverity.critical, 0);
    assert.equal(clean.processedData.anomalies.countsBySeverity.high, 0);
    assert.equal(clean.processedData.missingYears.missingAccountsYears.length, 0);
  });
});
