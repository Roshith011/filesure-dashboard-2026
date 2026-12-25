/**
 * FileSure MCA filings data-processing layer.
 *
 * Guarantees:
 *   - Never mutates the input dataset (original and processed data are strictly separated).
 *   - Never assumes missing values are zero (uses null + explicit status flags).
 *   - Never silently corrects suspicious values (every anomaly preserves raw evidence and IDs).
 *
 * Browser- and Node.js-compatible ES module (zero dependencies).
 */

import {
  deriveFinancialYearFromDate,
  diffDays,
  formatFinancialYear,
  getFinancialYearEndDate,
  parseFilingDate,
  parseFinancialYear,
} from './dateUtils.js';
import {
  convertToInr,
  DISPLAY_UNIT,
  formatLakhs,
  inrToCrores,
  inrToLakhs,
} from './unitUtils.js';

const DEFAULT_THRESHOLDS = Object.freeze({
  extremeDropPct: -50,
  extremeSpikePct: 500,
  rapidGrowthPct: 100,
  marginSimilarityTolerancePctPoints: 3,
  lateFilingBufferDays: 30,
  expectedScaleRatioMin: 70,
  expectedScaleRatioMax: 130,
});

function deepClone(value) {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object' || Object.isFrozen(obj)) {
    return obj;
  }
  Object.freeze(obj);
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return obj;
}

function roundTo(value, decimals = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return Number(value.toFixed(decimals));
}

function computeMedian(values) {
  const valid = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (valid.length === 0) {
    return null;
  }
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 === 0 ? (valid[mid - 1] + valid[mid]) / 2 : valid[mid];
}

function assertRawDataset(rawDataset) {
  if (!rawDataset || typeof rawDataset !== 'object' || !Array.isArray(rawDataset.filings)) {
    throw new TypeError('Expected dataset object containing a "filings" array.');
  }
}

function extractMonetaryFields(record) {
  if (record.form === 'Accounts') {
    const rev = convertToInr(record.revenue, record.unit);
    const prof = convertToInr(record.profit, record.unit);
    return {
      monetaryFieldType: 'accounts_unit_pair',
      originalUnit: record.unit ?? null,
      originalRevenue: record.revenue ?? null,
      originalProfit: record.profit ?? null,
      revenueInr: rev.inr,
      profitInr: prof.inr,
      revenueLakhs: inrToLakhs(rev.inr),
      profitLakhs: inrToLakhs(prof.inr),
      revenueCrores: inrToCrores(rev.inr),
      profitCrores: inrToCrores(prof.inr),
      displayUnit: DISPLAY_UNIT,
      displayRevenueFormatted: formatLakhs(inrToLakhs(rev.inr)),
      displayProfitFormatted: formatLakhs(inrToLakhs(prof.inr)),
      amountInr: null,
      amountLakhs: null,
      monetaryErrors: [rev.error, prof.error].filter(Boolean),
    };
  }

  // Event filings carry explicit *_inr fields
  let eventAmountField = null;
  let eventAmountInr = null;
  if ('capital_inr' in record) {
    eventAmountField = 'capital_inr';
    eventAmountInr = typeof record.capital_inr === 'number' && Number.isFinite(record.capital_inr) ? record.capital_inr : null;
  } else if ('raised_inr' in record) {
    eventAmountField = 'raised_inr';
    eventAmountInr = typeof record.raised_inr === 'number' && Number.isFinite(record.raised_inr) ? record.raised_inr : null;
  } else if ('amount_inr' in record) {
    eventAmountField = 'amount_inr';
    eventAmountInr = typeof record.amount_inr === 'number' && Number.isFinite(record.amount_inr) ? record.amount_inr : null;
  }

  const eventAmountLakhs = inrToLakhs(eventAmountInr);
  return {
    monetaryFieldType: eventAmountField ? 'explicit_inr' : 'none',
    originalUnit: eventAmountField ? 'rupees' : null,
    originalRevenue: null,
    originalProfit: null,
    revenueInr: null,
    profitInr: null,
    revenueLakhs: null,
    profitLakhs: null,
    revenueCrores: null,
    profitCrores: null,
    displayUnit: eventAmountField ? DISPLAY_UNIT : null,
    displayRevenueFormatted: null,
    displayProfitFormatted: null,
    amountField: eventAmountField,
    amountInr: eventAmountInr,
    amountLakhs: eventAmountLakhs,
    amountCrores: inrToCrores(eventAmountInr),
    displayAmountFormatted: eventAmountLakhs !== null ? formatLakhs(eventAmountLakhs) : null,
    monetaryErrors:
      eventAmountField && eventAmountInr === null
        ? [`Invalid numeric value for ${eventAmountField}: ${String(record[eventAmountField])}`]
        : [],
  };
}

/**
 * 1. normalizeFinancialData()
 * - Converts rupees, lakhs, and crores into exact INR.
 * - Produces ₹ Lakhs display values.
 * - Strictly parses filing dates into ISO YYYY-MM-DD while preserving raw dates.
 * - Preserves original values, units, and raw record snapshots untouched.
 */
export function normalizeFinancialData(rawDataset) {
  assertRawDataset(rawDataset);
  const originalSnapshot = deepClone(rawDataset.filings);

  const normalizedRecords = originalSnapshot.map((raw, sourceIndex) => {
    const dateInfo = parseFilingDate(raw.filed);
    const monetary = extractMonetaryFields(raw);
    const fyParsed = raw.financial_year !== null && raw.financial_year !== undefined
      ? parseFinancialYear(raw.financial_year)
      : null;

    const isRevisedNote =
      typeof raw.note === 'string' && raw.note.trim().toLowerCase().includes('revised');

    return {
      sourceIndex,
      id: raw.id ?? null,
      form: raw.form ?? null,
      financialYear: raw.financial_year ?? null,
      financialYearParsed: fyParsed,
      derivedEventFinancialYear:
        raw.financial_year == null && dateInfo.isValid
          ? deriveFinancialYearFromDate(dateInfo.isoDate)
          : null,
      originalFiled: raw.filed ?? null,
      filedDate: dateInfo.isoDate,
      filedDateFormat: dateInfo.format,
      filedDateTimestampUtc: dateInfo.timestampUtc,
      dateInfo,
      ...monetary,
      note: raw.note ?? null,
      isMarkedRevised: isRevisedNote,
      // Status defaults; refined by detectDuplicates() and handleRevisedFilings()
      status: 'active',
      isDuplicate: false,
      isSuperseded: false,
      // Preserved verbatim original copy
      original: deepFreeze(deepClone(raw)),
    };
  });

  const normalizedAccounts = normalizedRecords.filter((r) => r.form === 'Accounts');
  const conversionIssues = normalizedRecords.filter(
    (r) => !r.dateInfo.isValid || r.monetaryErrors.length > 0
  );

  return {
    company: rawDataset.company ?? null,
    datasetNote: rawDataset.note ?? null,
    displayUnit: DISPLAY_UNIT,
    totalRawRecords: originalSnapshot.length,
    normalizedRecords,
    normalizedAccounts,
    conversionIssues,
  };
}

/**
 * Computes a fingerprint for the substantive content of a filing (ignoring date string formatting).
 */
function substantiveSignature(record) {
  const { original } = record;
  const payload = {
    id: record.id,
    form: record.form,
    filedDate: record.filedDate ?? record.originalFiled,
    financialYear: record.financialYear,
    unit: record.originalUnit,
    revenue: record.originalRevenue,
    profit: record.originalProfit,
    amountInr: record.amountInr,
    shareholders: original.shareholders ?? null,
    shares: original.shares ?? null,
    lender: original.lender ?? null,
    name: original.name ?? null,
    directors: original.directors ?? null,
    note: record.note,
  };
  return JSON.stringify(payload);
}

/**
 * 2. detectDuplicates()
 * - Identifies duplicate filing IDs.
 * - Distinguishes exact duplicates (same substantive data, e.g., S1081 with different date formats)
 *   from conflicting duplicates (same ID with differing data).
 * - Marks duplicate records so downstream calculations exclude them.
 */
export function detectDuplicates(normalizedRecords) {
  if (!Array.isArray(normalizedRecords)) {
    throw new TypeError('detectDuplicates() expects an array of normalized records.');
  }

  const byId = new Map();
  for (const record of normalizedRecords) {
    const key = record.id ?? `__missing_id_${record.sourceIndex}`;
    if (!byId.has(key)) {
      byId.set(key, []);
    }
    byId.get(key).push(record);
  }

  const duplicateGroups = [];
  const duplicateRecords = [];
  const duplicateIndices = new Set();

  for (const [id, group] of byId.entries()) {
    if (group.length <= 1) {
      continue;
    }

    const signatures = new Set(group.map(substantiveSignature));
    const isExactMatch = signatures.size === 1;

    // Prefer ISO-formatted valid date as canonical record; otherwise earliest sourceIndex
    const sortedPreference = [...group].sort((a, b) => {
      const aScore = a.dateInfo.isValid && !a.dateInfo.isNonIso ? 0 : 1;
      const bScore = b.dateInfo.isValid && !b.dateInfo.isNonIso ? 0 : 1;
      if (aScore !== bScore) {
        return aScore - bScore;
      }
      return a.sourceIndex - b.sourceIndex;
    });

    const canonical = sortedPreference[0];
    const duplicates = sortedPreference.slice(1);

    for (const dup of duplicates) {
      duplicateIndices.add(dup.sourceIndex);
    }

    const differingFields = [];
    if (new Set(group.map((r) => r.originalFiled)).size > 1) {
      differingFields.push('filed (format/value)');
    }
    if (new Set(group.map((r) => r.revenueInr)).size > 1) {
      differingFields.push('revenue');
    }
    if (new Set(group.map((r) => r.profitInr)).size > 1) {
      differingFields.push('profit');
    }
    if (new Set(group.map((r) => r.originalUnit)).size > 1) {
      differingFields.push('unit');
    }
    if (new Set(group.map((r) => r.form)).size > 1) {
      differingFields.push('form');
    }
    if (new Set(group.map((r) => r.financialYear)).size > 1) {
      differingFields.push('financial_year');
    }

    duplicateGroups.push({
      id,
      count: group.length,
      isExactMatch,
      isConflicting: !isExactMatch,
      differingFields,
      canonicalSourceIndex: canonical.sourceIndex,
      canonicalFiled: canonical.originalFiled,
      duplicateSourceIndices: duplicates.map((d) => d.sourceIndex),
      occurrences: group.map((r) => ({
        sourceIndex: r.sourceIndex,
        filed: r.originalFiled,
        filedDate: r.filedDate,
        filedDateFormat: r.filedDateFormat,
        financialYear: r.financialYear,
        unit: r.originalUnit,
        revenue: r.originalRevenue,
        profit: r.originalProfit,
        isCanonical: r.sourceIndex === canonical.sourceIndex,
      })),
    });
  }

  const processedRecords = normalizedRecords.map((record) => {
    const isDup = duplicateIndices.has(record.sourceIndex);
    const group = duplicateGroups.find((g) => g.id === record.id) ?? null;
    const copy = {
      ...record,
      isDuplicate: isDup,
      status: isDup ? 'duplicate' : record.status,
      duplicateGroupSize: group ? group.count : 1,
      hasConflictingDuplicate: group ? group.isConflicting : false,
    };
    if (isDup) {
      duplicateRecords.push(copy);
    }
    return copy;
  });

  const uniqueRecords = processedRecords.filter((r) => !r.isDuplicate);

  return {
    duplicateCount: duplicateRecords.length,
    duplicateIdCount: duplicateGroups.length,
    hasConflictingDuplicates: duplicateGroups.some((g) => g.isConflicting),
    duplicateGroups,
    duplicateRecords,
    uniqueRecords,
    records: processedRecords,
  };
}

/**
 * 3. identifyMissingYears()
 * - Detects missing financial years for both Accounts and Annual return filings.
 * - Never treats missing values as zero (always null + explicit missing status).
 * - Notes non-periodic corporate events filed inside a missing Accounts FY.
 */
export function identifyMissingYears(records) {
  if (!Array.isArray(records)) {
    throw new TypeError('identifyMissingYears() expects an array of normalized records.');
  }

  const activeBase = records.filter((r) => !r.isDuplicate);
  const accounts = activeBase.filter((r) => r.form === 'Accounts' && r.financialYearParsed);
  const annualReturns = activeBase.filter((r) => r.form === 'Annual return' && r.financialYearParsed);

  const allAccountStartYears = accounts.map((r) => r.financialYearParsed.startYear);
  const presentAccountFYs = new Set(accounts.map((r) => r.financialYear));
  const presentAnnualReturnFYs = new Set(annualReturns.map((r) => r.financialYear));

  if (allAccountStartYears.length === 0) {
    return {
      coveredRange: null,
      expectedFinancialYears: [],
      presentAccountsYears: [],
      missingAccountsYears: [],
      missingAccountsEntries: [],
      presentAnnualReturnYears: [...presentAnnualReturnFYs].sort(),
      missingAnnualReturnYears: [],
      eventsInMissingAccountsYears: [],
    };
  }

  const minYear = Math.min(...allAccountStartYears);
  const maxYear = Math.max(...allAccountStartYears);

  const expectedFinancialYears = [];
  for (let y = minYear; y <= maxYear; y += 1) {
    expectedFinancialYears.push(formatFinancialYear(y));
  }

  const missingAccountsYears = expectedFinancialYears.filter((fy) => !presentAccountFYs.has(fy));
  const missingAnnualReturnYears = expectedFinancialYears.filter(
    (fy) => !presentAnnualReturnFYs.has(fy)
  );

  // Check if the company filed any non-periodic events during a missing Accounts FY
  const eventsInMissingAccountsYears = activeBase
    .filter(
      (r) =>
        r.derivedEventFinancialYear &&
        missingAccountsYears.includes(r.derivedEventFinancialYear)
    )
    .map((r) => ({
      id: r.id,
      form: r.form,
      filedDate: r.filedDate,
      derivedEventFinancialYear: r.derivedEventFinancialYear,
    }));

  const missingAccountsEntries = missingAccountsYears.map((fy) => {
    const eventsDuringFy = eventsInMissingAccountsYears.filter(
      (e) => e.derivedEventFinancialYear === fy
    );
    return {
      financialYear: fy,
      financialYearParsed: parseFinancialYear(fy),
      status: 'missing',
      isMissing: true,
      revenueInr: null,
      profitInr: null,
      revenueLakhs: null,
      profitLakhs: null,
      netMarginPct: null,
      note:
        eventsDuringFy.length > 0
          ? `No Accounts filing found, though ${eventsDuringFy.length} corporate event filing(s) occurred during this FY (${eventsDuringFy.map((e) => e.id).join(', ')}).`
          : 'No Accounts filing found. Missing value is kept as null (never treated as zero).',
      eventsDuringFy,
    };
  });

  return {
    coveredRange: {
      from: formatFinancialYear(minYear),
      to: formatFinancialYear(maxYear),
      totalYearsInSpan: expectedFinancialYears.length,
    },
    expectedFinancialYears,
    presentAccountsYears: expectedFinancialYears.filter((fy) => presentAccountFYs.has(fy)),
    missingAccountsYears,
    missingAccountsEntries,
    presentAnnualReturnYears: expectedFinancialYears.filter((fy) => presentAnnualReturnFYs.has(fy)),
    missingAnnualReturnYears,
    eventsInMissingAccountsYears,
  };
}

/**
 * 4. handleRevisedFilings()
 * - Groups non-duplicate Accounts filings by financial_year.
 * - Uses the latest revised filing (e.g., S1171 for 2021-22) as active.
 * - Preserves superseded original filings (e.g., S1166) as historical records.
 * - Computes exact deltas between original and revised figures.
 */
export function handleRevisedFilings(records) {
  if (!Array.isArray(records)) {
    throw new TypeError('handleRevisedFilings() expects an array of normalized records.');
  }

  const accountsByFy = new Map();
  for (const record of records) {
    if (record.isDuplicate || record.form !== 'Accounts' || !record.financialYear) {
      continue;
    }
    if (!accountsByFy.has(record.financialYear)) {
      accountsByFy.set(record.financialYear, []);
    }
    accountsByFy.get(record.financialYear).push(record);
  }

  const revisionGroups = [];
  const supersededIds = new Map(); // sourceIndex -> activeRecord
  const activeAccounts = [];
  const historicalAccounts = [];

  for (const [fy, group] of [...accountsByFy.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (group.length === 1) {
      activeAccounts.push({
        ...group[0],
        isActive: true,
        isSuperseded: false,
        revisionCount: 1,
        hasRevisionHistory: false,
      });
      continue;
    }

    // Order from earliest/original to latest/revised:
    //   1. Non-revised before explicitly marked "Revised"
    //   2. Earlier valid filedDate before later valid filedDate
    //   3. Source index as deterministic tie-breaker
    const ordered = [...group].sort((a, b) => {
      if (a.isMarkedRevised !== b.isMarkedRevised) {
        return a.isMarkedRevised ? 1 : -1;
      }
      if (a.filedDateTimestampUtc !== null && b.filedDateTimestampUtc !== null) {
        if (a.filedDateTimestampUtc !== b.filedDateTimestampUtc) {
          return a.filedDateTimestampUtc - b.filedDateTimestampUtc;
        }
      }
      return a.sourceIndex - b.sourceIndex;
    });

    const activeRecord = ordered[ordered.length - 1];
    const supersededRecords = ordered.slice(0, -1);
    const originalRecord = ordered[0];

    const isAmbiguousSameDate =
      supersededRecords.some(
        (s) =>
          s.filedDate !== null &&
          s.filedDate === activeRecord.filedDate &&
          s.isMarkedRevised === activeRecord.isMarkedRevised
      );

    for (const oldRec of supersededRecords) {
      supersededIds.set(oldRec.sourceIndex, activeRecord);
      historicalAccounts.push({
        ...oldRec,
        status: 'superseded',
        isActive: false,
        isSuperseded: true,
        supersededById: activeRecord.id,
        supersededByFiledDate: activeRecord.filedDate,
      });
    }

    const revenueDiffInr =
      activeRecord.revenueInr !== null && originalRecord.revenueInr !== null
        ? activeRecord.revenueInr - originalRecord.revenueInr
        : null;
    const profitDiffInr =
      activeRecord.profitInr !== null && originalRecord.profitInr !== null
        ? activeRecord.profitInr - originalRecord.profitInr
        : null;

    const revenueDiffPct =
      revenueDiffInr !== null && originalRecord.revenueInr !== 0
        ? roundTo((revenueDiffInr / Math.abs(originalRecord.revenueInr)) * 100, 2)
        : null;
    const profitDiffPct =
      profitDiffInr !== null && originalRecord.profitInr !== 0
        ? roundTo((profitDiffInr / Math.abs(originalRecord.profitInr)) * 100, 2)
        : null;

    const origMargin =
      originalRecord.revenueInr && originalRecord.profitInr !== null
        ? (originalRecord.profitInr / originalRecord.revenueInr) * 100
        : null;
    const revMargin =
      activeRecord.revenueInr && activeRecord.profitInr !== null
        ? (activeRecord.profitInr / activeRecord.revenueInr) * 100
        : null;

    const revisionEntry = {
      financialYear: fy,
      activeId: activeRecord.id,
      activeFiledDate: activeRecord.filedDate,
      activeNote: activeRecord.note,
      hasExplicitRevisedNote: activeRecord.isMarkedRevised,
      isAmbiguousSameDate,
      supersededIds: supersededRecords.map((s) => s.id),
      originalId: originalRecord.id,
      originalFiledDate: originalRecord.filedDate,
      daysBetweenOriginalAndRevision: diffDays(originalRecord.filedDate, activeRecord.filedDate),
      delta: {
        revenueInr: revenueDiffInr,
        revenueLakhs: inrToLakhs(revenueDiffInr),
        revenuePct: revenueDiffPct,
        profitInr: profitDiffInr,
        profitLakhs: inrToLakhs(profitDiffInr),
        profitPct: profitDiffPct,
        netMarginBps:
          origMargin !== null && revMargin !== null
            ? Math.round((revMargin - origMargin) * 100)
            : null,
      },
      activeRecord,
      supersededRecords,
    };

    revisionGroups.push(revisionEntry);

    activeAccounts.push({
      ...activeRecord,
      status: 'active',
      isActive: true,
      isSuperseded: false,
      revisionCount: ordered.length,
      hasRevisionHistory: true,
      revisionSummary: revisionEntry,
    });
  }

  const updatedRecords = records.map((record) => {
    if (supersededIds.has(record.sourceIndex)) {
      const replacement = supersededIds.get(record.sourceIndex);
      return {
        ...record,
        status: 'superseded',
        isActive: false,
        isSuperseded: true,
        supersededById: replacement.id,
        supersededByFiledDate: replacement.filedDate,
      };
    }
    return record;
  });

  return {
    revisionCount: revisionGroups.length,
    revisionGroups,
    activeAccounts,
    historicalAccounts,
    records: updatedRecords,
  };
}

function classifyProfitChange(prevProfit, currProfit) {
  if (prevProfit === null || currProfit === null) {
    return null;
  }
  if (prevProfit === 0) {
    if (currProfit > 0) return 'turned_profitable';
    if (currProfit < 0) return 'turned_loss';
    return 'flat';
  }
  if (prevProfit < 0 && currProfit > 0) return 'turned_profitable';
  if (prevProfit > 0 && currProfit < 0) return 'turned_loss';
  if (prevProfit < 0 && currProfit < 0) {
    if (currProfit > prevProfit) return 'loss_narrowed';
    if (currProfit < prevProfit) return 'loss_widened';
    return 'flat';
  }
  if (currProfit > prevProfit) return 'profit_increased';
  if (currProfit < prevProfit) return 'profit_decreased';
  return 'flat';
}

/**
 * 5. calculateFinancialMetrics()
 * - Calculates net profit margin, revenue growth, and profit growth.
 * - Never calculates misleading single-year YoY growth across missing years.
 * - Provides separate multi-year bridge (cumulative + CAGR) when a gap precedes a year.
 * - Avoids misleading negative-base profit % by reporting null + trend label for turnarounds.
 * - Flags partial operating first year when incorporation date falls within that FY.
 */
export function calculateFinancialMetrics(
  activeAccounts,
  missingYearsInfo = null,
  options = {}
) {
  if (!Array.isArray(activeAccounts)) {
    throw new TypeError('calculateFinancialMetrics() expects an array of active Accounts records.');
  }

  const incorporationDate = options.incorporationDate ?? null;
  const incParsed = incorporationDate ? parseFilingDate(incorporationDate) : null;

  // Build ordered timeline of active FYs and explicit missing FY slots
  const missingList = missingYearsInfo?.missingAccountsEntries ?? [];
  const entries = [
    ...activeAccounts.map((acc) => ({
      type: 'filed',
      sortYear: acc.financialYearParsed?.startYear ?? parseFinancialYear(acc.financialYear)?.startYear ?? 0,
      record: acc,
    })),
    ...missingList.map((m) => ({
      type: 'missing',
      sortYear: m.financialYearParsed?.startYear ?? parseFinancialYear(m.financialYear)?.startYear ?? 0,
      missing: m,
    })),
  ].sort((a, b) => a.sortYear - b.sortYear);

  const metricsByYear = [];
  let lastFiledMetric = null;

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];

    if (entry.type === 'missing') {
      metricsByYear.push({
        financialYear: entry.missing.financialYear,
        status: 'missing',
        isMissing: true,
        filingId: null,
        filedDate: null,
        originalUnit: null,
        originalRevenue: null,
        originalProfit: null,
        revenueInr: null,
        profitInr: null,
        revenueLakhs: null,
        profitLakhs: null,
        netProfitMarginPct: null,
        yoyRevenueGrowthPct: null,
        yoyProfitGrowthPct: null,
        revenueChangeLakhs: null,
        profitChangeLakhs: null,
        profitTrendLabel: null,
        growthSkippedReason: 'missing_filing',
        multiYearBridge: null,
        isPartialYear: false,
        operatingDays: null,
        hasRevisionHistory: false,
        note: entry.missing.note,
      });
      continue;
    }

    const acc = entry.record;
    const revInr = acc.revenueInr;
    const profInr = acc.profitInr;
    const fyEndIso = getFinancialYearEndDate(acc.financialYear);
    const fyStartIso = acc.financialYearParsed ? `${acc.financialYearParsed.startYear}-04-01` : null;

    // Detect partial operating year (incorporation strictly inside this FY)
    let isPartialYear = false;
    let operatingDays = null;
    if (
      incParsed?.isValid &&
      fyStartIso &&
      fyEndIso &&
      incParsed.isoDate > fyStartIso &&
      incParsed.isoDate <= fyEndIso
    ) {
      isPartialYear = true;
      operatingDays = diffDays(incParsed.isoDate, fyEndIso) + 1;
    }

    const netProfitMarginPct =
      revInr !== null && revInr > 0 && profInr !== null
        ? roundTo((profInr / revInr) * 100, 2)
        : null;

    const metric = {
      financialYear: acc.financialYear,
      status: 'active',
      isMissing: false,
      filingId: acc.id,
      filedDate: acc.filedDate,
      originalFiled: acc.originalFiled,
      originalUnit: acc.originalUnit,
      originalRevenue: acc.originalRevenue,
      originalProfit: acc.originalProfit,
      revenueInr: revInr,
      profitInr: profInr,
      revenueLakhs: acc.revenueLakhs,
      profitLakhs: acc.profitLakhs,
      displayRevenueFormatted: formatLakhs(acc.revenueLakhs),
      displayProfitFormatted: formatLakhs(acc.profitLakhs),
      netProfitMarginPct,
      yoyRevenueGrowthPct: null,
      yoyProfitGrowthPct: null,
      revenueChangeInr: null,
      revenueChangeLakhs: null,
      profitChangeInr: null,
      profitChangeLakhs: null,
      profitTrendLabel: null,
      growthSkippedReason: null,
      multiYearBridge: null,
      isPartialYear,
      operatingDays,
      daysAfterFyEnd: fyEndIso && acc.filedDate ? diffDays(fyEndIso, acc.filedDate) : null,
      hasRevisionHistory: Boolean(acc.hasRevisionHistory),
      revisionSummary: acc.revisionSummary ?? null,
    };

    if (!lastFiledMetric) {
      metric.growthSkippedReason = 'first_available_fy';
    } else {
      const yearGap = entry.sortYear - lastFiledMetric._sortYear;
      if (yearGap === 1) {
        // Consecutive FY: safe to calculate single-year YoY metrics
        if (revInr !== null && lastFiledMetric.revenueInr !== null) {
          metric.revenueChangeInr = revInr - lastFiledMetric.revenueInr;
          metric.revenueChangeLakhs = inrToLakhs(metric.revenueChangeInr);
          metric.yoyRevenueGrowthPct =
            lastFiledMetric.revenueInr > 0
              ? roundTo(((revInr - lastFiledMetric.revenueInr) / lastFiledMetric.revenueInr) * 100, 2)
              : null;
        }
        if (profInr !== null && lastFiledMetric.profitInr !== null) {
          metric.profitChangeInr = profInr - lastFiledMetric.profitInr;
          metric.profitChangeLakhs = inrToLakhs(metric.profitChangeInr);
          metric.profitTrendLabel = classifyProfitChange(lastFiledMetric.profitInr, profInr);

          // Avoid misleading % when prior profit <= 0
          if (lastFiledMetric.profitInr > 0) {
            metric.yoyProfitGrowthPct = roundTo(
              ((profInr - lastFiledMetric.profitInr) / lastFiledMetric.profitInr) * 100,
              2
            );
          } else {
            metric.yoyProfitGrowthPct = null;
          }
        }
        if (lastFiledMetric.isPartialYear) {
          metric.growthCaveat = `Prior FY (${lastFiledMetric.financialYear}) was a partial year (${lastFiledMetric.operatingDays} days).`;
        }
      } else {
        // Missing year(s) in between: skip single-year YoY to prevent misleading comparisons
        metric.growthSkippedReason = 'missing_previous_fy';
        const cumRevDiffInr =
          revInr !== null && lastFiledMetric.revenueInr !== null
            ? revInr - lastFiledMetric.revenueInr
            : null;
        const cumRevPct =
          cumRevDiffInr !== null && lastFiledMetric.revenueInr > 0
            ? roundTo((cumRevDiffInr / lastFiledMetric.revenueInr) * 100, 2)
            : null;
        const cagrRevPct =
          revInr !== null &&
          lastFiledMetric.revenueInr !== null &&
          revInr > 0 &&
          lastFiledMetric.revenueInr > 0
            ? roundTo(((revInr / lastFiledMetric.revenueInr) ** (1 / yearGap) - 1) * 100, 2)
            : null;
        const cumProfDiffInr =
          profInr !== null && lastFiledMetric.profitInr !== null
            ? profInr - lastFiledMetric.profitInr
            : null;

        metric.multiYearBridge = {
          fromFinancialYear: lastFiledMetric.financialYear,
          toFinancialYear: acc.financialYear,
          spanYears: yearGap,
          revenueChangeLakhs: inrToLakhs(cumRevDiffInr),
          cumulativeRevenueGrowthPct: cumRevPct,
          revenueCagrPct: cagrRevPct,
          profitChangeLakhs: inrToLakhs(cumProfDiffInr),
          profitTrendLabel: classifyProfitChange(lastFiledMetric.profitInr, profInr),
        };
      }
    }

    lastFiledMetric = { ...metric, _sortYear: entry.sortYear };
    metricsByYear.push(metric);
  }

  const filedOnly = metricsByYear.filter((m) => !m.isMissing);
  const totalRevenueInrAsStated = filedOnly.reduce((sum, m) => sum + (m.revenueInr ?? 0), 0);
  const totalProfitInrAsStated = filedOnly.reduce((sum, m) => sum + (m.profitInr ?? 0), 0);

  return {
    displayUnit: DISPLAY_UNIT,
    byYear: metricsByYear,
    summaryAsStated: {
      filedYearCount: filedOnly.length,
      missingYearCount: metricsByYear.length - filedOnly.length,
      totalRevenueInr: totalRevenueInrAsStated,
      totalProfitInr: totalProfitInrAsStated,
      totalRevenueLakhs: inrToLakhs(totalRevenueInrAsStated),
      totalProfitLakhs: inrToLakhs(totalProfitInrAsStated),
      caveat:
        'Totals sum stated values only across filed years (excluding duplicates and superseded originals). Check detected anomalies (e.g., missing years or suspected unit mismatches) before using in headlines.',
    },
  };
}

/**
 * Pairs Loan registered and Loan repaid records heuristically by lender + amount_inr.
 * (No loan_id / charge_id exists in the MCA JSON.)
 */
function findLoanPairs(records) {
  const active = records.filter((r) => !r.isDuplicate);
  const registered = active.filter((r) => r.form === 'Loan registered');
  const repaid = active.filter((r) => r.form === 'Loan repaid');
  const pairs = [];
  const usedRepaid = new Set();

  for (const reg of registered) {
    const match = repaid.find(
      (rep) =>
        !usedRepaid.has(rep.sourceIndex) &&
        rep.original.lender === reg.original.lender &&
        rep.amountInr === reg.amountInr
    );
    if (match) {
      usedRepaid.add(match.sourceIndex);
      pairs.push({
        registered: reg,
        repaid: match,
        lender: reg.original.lender,
        amountInr: reg.amountInr,
        amountLakhs: reg.amountLakhs,
        daysBetween: diffDays(reg.filedDate, match.filedDate),
        isImpossibleOrder:
          reg.filedDateTimestampUtc !== null &&
          match.filedDateTimestampUtc !== null &&
          match.filedDateTimestampUtc < reg.filedDateTimestampUtc,
      });
    }
  }
  return pairs;
}

/**
 * 6. detectAnomalies()
 * - Detects suspicious revenue and profit movements.
 * - Detects possible unit mismatch in S1239 (without auto-correcting!).
 * - Detects loan date inconsistency between S1102 and S1190 (without auto-correcting!).
 * - Detects late filings, out-of-order source records, date format inconsistencies,
 *   duplicates, missing years, revisions, and other data-quality issues.
 * - Every anomaly includes filingIds, structured evidence, severity, and recommendation.
 */
export function detectAnomalies(context, customThresholds = {}) {
  const thresholds = { ...DEFAULT_THRESHOLDS, ...customThresholds };
  const {
    normalizedRecords = [],
    duplicates = null,
    missingYears = null,
    revisions = null,
    metrics = null,
  } = context ?? {};

  const anomalies = [];
  let seq = 1;
  const pushAnomaly = (item) => {
    anomalies.push({
      anomalyId: `A${String(seq).padStart(2, '0')}`,
      autoCorrected: false,
      ...item,
    });
    seq += 1;
  };

  // --- A. Possible unit mismatch (e.g., S1239) ---
  const filedMetrics = (metrics?.byYear ?? []).filter((m) => !m.isMissing);
  for (let i = 1; i < filedMetrics.length - 1; i += 1) {
    const prev = filedMetrics[i - 1];
    const curr = filedMetrics[i];
    const next = filedMetrics[i + 1];

    const isConsecutive =
      parseFinancialYear(curr.financialYear)?.startYear -
        parseFinancialYear(prev.financialYear)?.startYear ===
        1 &&
      parseFinancialYear(next.financialYear)?.startYear -
        parseFinancialYear(curr.financialYear)?.startYear ===
        1;

    if (
      !isConsecutive ||
      !prev.revenueInr ||
      !curr.revenueInr ||
      !next.revenueInr ||
      curr.originalUnit === prev.originalUnit
    ) {
      continue;
    }

    const dropRatio = prev.revenueInr / curr.revenueInr;
    const reboundRatio = next.revenueInr / curr.revenueInr;
    const unitChangeMatchesCroresToLakhs =
      prev.originalUnit === 'crores' && curr.originalUnit === 'lakhs';

    const marginCloseToPrev =
      prev.netProfitMarginPct !== null &&
      curr.netProfitMarginPct !== null &&
      Math.abs(prev.netProfitMarginPct - curr.netProfitMarginPct) <=
        thresholds.marginSimilarityTolerancePctPoints;
    const marginCloseToNext =
      next.netProfitMarginPct !== null &&
      curr.netProfitMarginPct !== null &&
      Math.abs(next.netProfitMarginPct - curr.netProfitMarginPct) <=
        thresholds.marginSimilarityTolerancePctPoints;

    const looksLike100xScaleError =
      unitChangeMatchesCroresToLakhs &&
      reboundRatio >= thresholds.expectedScaleRatioMin &&
      reboundRatio <= thresholds.expectedScaleRatioMax &&
      dropRatio >= thresholds.expectedScaleRatioMin / 2 &&
      marginCloseToPrev &&
      marginCloseToNext;

    if (looksLike100xScaleError) {
      const hypRevLakhs = roundTo(curr.originalRevenue * 100, 2);
      const hypProfLakhs = roundTo(curr.originalProfit * 100, 2);
      pushAnomaly({
        code: 'POSSIBLE_UNIT_MISMATCH',
        category: 'financial_data_quality',
        severity: 'critical',
        title: `Possible 100× unit mismatch in ${curr.financialYear} (${curr.filingId})`,
        description: `${curr.filingId} reports unit "${curr.originalUnit}" immediately after ${prev.filingId} used "${prev.originalUnit}". Revenue drops ${curr.yoyRevenueGrowthPct}% then rebounds +${next.yoyRevenueGrowthPct}% while net profit margin stays nearly identical (${prev.netProfitMarginPct}% → ${curr.netProfitMarginPct}% → ${next.netProfitMarginPct}%). Not auto-corrected.`,
        filingIds: [prev.filingId, curr.filingId, next.filingId],
        financialYear: curr.financialYear,
        evidence: {
          stated: {
            filingId: curr.filingId,
            unit: curr.originalUnit,
            revenue: curr.originalRevenue,
            profit: curr.originalProfit,
            revenueLakhs: curr.revenueLakhs,
            profitLakhs: curr.profitLakhs,
            netProfitMarginPct: curr.netProfitMarginPct,
          },
          neighbors: {
            previous: {
              filingId: prev.filingId,
              financialYear: prev.financialYear,
              unit: prev.originalUnit,
              revenueLakhs: prev.revenueLakhs,
              profitLakhs: prev.profitLakhs,
              netProfitMarginPct: prev.netProfitMarginPct,
            },
            next: {
              filingId: next.filingId,
              financialYear: next.financialYear,
              unit: next.originalUnit,
              revenueLakhs: next.revenueLakhs,
              profitLakhs: next.profitLakhs,
              netProfitMarginPct: next.netProfitMarginPct,
            },
          },
          asStatedRatios: {
            dropPct: curr.yoyRevenueGrowthPct,
            reboundPct: next.yoyRevenueGrowthPct,
            prevToCurrRatio: roundTo(dropRatio, 2),
            currToNextRatio: roundTo(reboundRatio, 2),
          },
          hypotheticalIfCroresUnverified: {
            revenueLakhs: hypRevLakhs,
            profitLakhs: hypProfLakhs,
            impliedYoYFromPrevRevPct: roundTo(((hypRevLakhs - prev.revenueLakhs) / prev.revenueLakhs) * 100, 2),
            impliedYoYToNextRevPct: roundTo(((next.revenueLakhs - hypRevLakhs) / hypRevLakhs) * 100, 2),
          },
        },
        recommendation:
          'Display as-stated values with a prominent warning banner. Never silently rewrite "lakhs" to "crores"; optionally offer an explicit user-toggled diagnostic preview.',
      });
    }
  }

  // --- B. Loan chronological inconsistency (S1102 vs S1190) ---
  const loanPairs = findLoanPairs(normalizedRecords);
  for (const pair of loanPairs) {
    if (pair.isImpossibleOrder) {
      const prevNeighbor = normalizedRecords.find((r) => r.sourceIndex === pair.repaid.sourceIndex - 1);
      const nextNeighbor = normalizedRecords.find((r) => r.sourceIndex === pair.repaid.sourceIndex + 1);
      pushAnomaly({
        code: 'LOAN_REPAID_BEFORE_REGISTERED',
        category: 'chronology',
        severity: 'critical',
        title: `Loan repaid ${Math.abs(pair.daysBetween)} days before registration (${pair.repaid.id} vs ${pair.registered.id})`,
        description: `${pair.repaid.id} ("Loan repaid", filed ${pair.repaid.originalFiled}) is ${Math.abs(pair.daysBetween)} days earlier than ${pair.registered.id} ("Loan registered", filed ${pair.registered.originalFiled}) for ${pair.lender} (${formatLakhs(pair.amountLakhs)}). Not auto-corrected.`,
        filingIds: [pair.registered.id, pair.repaid.id],
        evidence: {
          lender: pair.lender,
          amountInr: pair.amountInr,
          amountLakhs: pair.amountLakhs,
          registered: { id: pair.registered.id, filed: pair.registered.originalFiled, sourceIndex: pair.registered.sourceIndex },
          repaid: { id: pair.repaid.id, filed: pair.repaid.originalFiled, sourceIndex: pair.repaid.sourceIndex },
          signedDaysBetween: pair.daysBetween,
          sequenceClue: {
            note: 'ID and array neighbors suggest the repayment date may be erroneous, though this is unconfirmed.',
            previousArrayRecord: prevNeighbor ? { id: prevNeighbor.id, filed: prevNeighbor.filedDate } : null,
            nextArrayRecord: nextNeighbor ? { id: nextNeighbor.id, filed: nextNeighbor.filedDate } : null,
          },
        },
        recommendation:
          'Preserve original date and flag both the repayment record and timeline entry as chronologically contradictory until verified.',
      });
    }
  }

  // --- C. Suspicious / notable revenue & profit movements ---
  for (let i = 0; i < filedMetrics.length; i += 1) {
    const m = filedMetrics[i];
    const prev = i > 0 ? filedMetrics[i - 1] : null;

    if (m.growthSkippedReason === 'missing_previous_fy' || !prev) {
      continue;
    }

    if (m.yoyRevenueGrowthPct !== null && m.yoyRevenueGrowthPct <= thresholds.extremeDropPct) {
      pushAnomaly({
        code: 'EXTREME_REVENUE_DROP',
        category: 'financial_movement',
        severity: 'high',
        title: `Extreme revenue drop of ${m.yoyRevenueGrowthPct}% in ${m.financialYear}`,
        description: `As-stated revenue dropped from ${formatLakhs(prev.revenueLakhs)} (${prev.financialYear}) to ${formatLakhs(m.revenueLakhs)} (${m.financialYear}), and profit moved from ${formatLakhs(prev.profitLakhs)} to ${formatLakhs(m.profitLakhs)}.`,
        filingIds: [prev.filingId, m.filingId],
        financialYear: m.financialYear,
        evidence: {
          previousFy: prev.financialYear,
          previousRevenueLakhs: prev.revenueLakhs,
          currentRevenueLakhs: m.revenueLakhs,
          yoyRevenueGrowthPct: m.yoyRevenueGrowthPct,
          previousProfitLakhs: prev.profitLakhs,
          currentProfitLakhs: m.profitLakhs,
          yoyProfitGrowthPct: m.yoyProfitGrowthPct,
        },
        recommendation:
          'Investigate source unit/scale accuracy before interpreting as a business collapse.',
      });
    } else if (m.yoyRevenueGrowthPct !== null && m.yoyRevenueGrowthPct >= thresholds.extremeSpikePct) {
      pushAnomaly({
        code: 'EXTREME_REVENUE_SPIKE',
        category: 'financial_movement',
        severity: 'high',
        title: `Extreme revenue spike of +${m.yoyRevenueGrowthPct}% in ${m.financialYear}`,
        description: `As-stated revenue surged from ${formatLakhs(prev.revenueLakhs)} (${prev.financialYear}) to ${formatLakhs(m.revenueLakhs)} (${m.financialYear}), and profit jumped from ${formatLakhs(prev.profitLakhs)} to ${formatLakhs(m.profitLakhs)} (+${m.yoyProfitGrowthPct}%).`,
        filingIds: [prev.filingId, m.filingId],
        financialYear: m.financialYear,
        evidence: {
          previousFy: prev.financialYear,
          previousRevenueLakhs: prev.revenueLakhs,
          currentRevenueLakhs: m.revenueLakhs,
          yoyRevenueGrowthPct: m.yoyRevenueGrowthPct,
          previousProfitLakhs: prev.profitLakhs,
          currentProfitLakhs: m.profitLakhs,
          yoyProfitGrowthPct: m.yoyProfitGrowthPct,
        },
        recommendation:
          'Verify whether prior year baseline suffered a unit mismatch before highlighting as genuine hyper-growth.',
      });
    } else if (m.yoyRevenueGrowthPct !== null && m.yoyRevenueGrowthPct >= thresholds.rapidGrowthPct) {
      pushAnomaly({
        code: 'RAPID_REVENUE_GROWTH',
        category: 'financial_movement',
        severity: 'low',
        title: `Rapid revenue growth of +${m.yoyRevenueGrowthPct}% in ${m.financialYear}${prev.isPartialYear ? ' (partial prior FY)' : ''}`,
        description: prev.isPartialYear
          ? `Revenue rose from ${formatLakhs(prev.revenueLakhs)} (${prev.financialYear}, partial ${prev.operatingDays}-day year) to ${formatLakhs(m.revenueLakhs)} (${m.financialYear}).`
          : `Revenue rose from ${formatLakhs(prev.revenueLakhs)} (${prev.financialYear}) to ${formatLakhs(m.revenueLakhs)} (${m.financialYear}), with profit moving from ${formatLakhs(prev.profitLakhs)} to ${formatLakhs(m.profitLakhs)}.`,
        filingIds: [prev.filingId, m.filingId],
        financialYear: m.financialYear,
        evidence: {
          previousRevenueLakhs: prev.revenueLakhs,
          currentRevenueLakhs: m.revenueLakhs,
          yoyRevenueGrowthPct: m.yoyRevenueGrowthPct,
          yoyProfitGrowthPct: m.yoyProfitGrowthPct,
          priorYearWasPartial: prev.isPartialYear,
          priorYearOperatingDays: prev.operatingDays,
        },
        recommendation: prev.isPartialYear
          ? 'Note the partial first operating year when telling the growth story.'
          : 'Contextualize alongside early-stage scaling and capital events (e.g., share allotment).',
      });
    }

    if (m.profitTrendLabel === 'turned_loss' && m.yoyRevenueGrowthPct !== null && m.yoyRevenueGrowthPct > -25) {
      pushAnomaly({
        code: 'PROFIT_SWING_TO_LOSS',
        category: 'financial_movement',
        severity: 'low',
        title: `Sharp swing to loss in ${m.financialYear} despite modest revenue dip`,
        description: `Revenue changed only ${m.yoyRevenueGrowthPct}% (${formatLakhs(prev.revenueLakhs)} → ${formatLakhs(m.revenueLakhs)}), while profit swung from ${formatLakhs(prev.profitLakhs)} to ${formatLakhs(m.profitLakhs)} (${m.yoyProfitGrowthPct}%, margin ${prev.netProfitMarginPct}% → ${m.netProfitMarginPct}%).`,
        filingIds: [prev.filingId, m.filingId],
        financialYear: m.financialYear,
        evidence: {
          revenueChangePct: m.yoyRevenueGrowthPct,
          previousProfitLakhs: prev.profitLakhs,
          currentProfitLakhs: m.profitLakhs,
          profitChangeLakhs: m.profitChangeLakhs,
          profitChangePct: m.yoyProfitGrowthPct,
          previousMarginPct: prev.netProfitMarginPct,
          currentMarginPct: m.netProfitMarginPct,
        },
        recommendation:
          'Highlight as a notable profitability event without asserting unverified causes (no expense breakdown in JSON).',
      });
    }
  }

  // --- D. Late Accounts filings ---
  const nonSupersededNonDupAccounts = normalizedRecords.filter(
    (r) => !r.isDuplicate && !r.isSuperseded && r.form === 'Accounts' && r.financialYear && r.filedDate
  );
  const originalFilingLags = normalizedRecords
    .filter(
      (r) =>
        !r.isDuplicate &&
        !r.isMarkedRevised &&
        r.form === 'Accounts' &&
        r.financialYear &&
        r.filedDate
    )
    .map((r) => diffDays(getFinancialYearEndDate(r.financialYear), r.filedDate))
    .filter((d) => d !== null);

  const medianLagDays = computeMedian(originalFilingLags);
  if (medianLagDays !== null) {
    for (const acc of nonSupersededNonDupAccounts) {
      if (acc.isMarkedRevised) {
        continue; // Revised filing date naturally occurs after original submission
      }
      const fyEnd = getFinancialYearEndDate(acc.financialYear);
      const daysAfterFyEnd = diffDays(fyEnd, acc.filedDate);
      if (daysAfterFyEnd !== null && daysAfterFyEnd > medianLagDays + thresholds.lateFilingBufferDays) {
        pushAnomaly({
          code: 'LATE_ACCOUNTS_FILING',
          category: 'timeliness',
          severity: 'low',
          title: `Late Accounts filing for ${acc.financialYear} (${acc.id})`,
          description: `${acc.id} was filed on ${acc.filedDate}, which is ${daysAfterFyEnd} days after FY end (${fyEnd}) — ${Math.round(daysAfterFyEnd - medianLagDays)} days later than the company's median original filing lag of ${Math.round(medianLagDays)} days.`,
          filingIds: [acc.id],
          financialYear: acc.financialYear,
          evidence: {
            filedDate: acc.filedDate,
            fyEndDate: fyEnd,
            daysAfterFyEnd,
            companyMedianLagDays: medianLagDays,
            deltaFromMedianDays: daysAfterFyEnd - medianLagDays,
          },
          recommendation:
            'Flag objectively as later than typical filing pattern; do not assert non-compliance without deadline/extension data.',
        });
      }
    }
  }

  // --- E. Incorrectly ordered filings in source array ---
  const validBySourceOrder = [...normalizedRecords].sort((a, b) => a.sourceIndex - b.sourceIndex);
  for (let i = 1; i < validBySourceOrder.length; i += 1) {
    const prev = validBySourceOrder[i - 1];
    const curr = validBySourceOrder[i];
    if (
      prev.filedDateTimestampUtc !== null &&
      curr.filedDateTimestampUtc !== null &&
      curr.filedDateTimestampUtc < prev.filedDateTimestampUtc
    ) {
      const daysEarlier = diffDays(prev.filedDate, curr.filedDate);
      pushAnomaly({
        code: 'OUT_OF_ORDER_SOURCE_ARRAY',
        category: 'chronology',
        severity: 'medium',
        title: `Source array out of date order: ${curr.id} before ${prev.id}'s timeline position`,
        description: `${curr.id} (source index ${curr.sourceIndex}, filed ${curr.filedDate}) appears after ${prev.id} (source index ${prev.sourceIndex}, filed ${prev.filedDate}), ${Math.abs(daysEarlier)} days earlier.`,
        filingIds: [prev.id, curr.id],
        evidence: {
          previousRecord: { id: prev.id, form: prev.form, sourceIndex: prev.sourceIndex, filed: prev.originalFiled, filedDate: prev.filedDate },
          currentRecord: { id: curr.id, form: curr.form, sourceIndex: curr.sourceIndex, filed: curr.originalFiled, filedDate: curr.filedDate },
          signedDaysDelta: daysEarlier,
        },
        recommendation:
          'Never rely on raw JSON array order; always sort timeline views by normalized ISO filing date.',
      });
    }
  }

  // --- F. Inconsistent / non-ISO date formats ---
  for (const rec of normalizedRecords) {
    if (!rec.dateInfo.isValid) {
      pushAnomaly({
        code: 'INVALID_FILING_DATE',
        category: 'data_format',
        severity: 'high',
        title: `Invalid filing date in ${rec.id}`,
        description: rec.dateInfo.error,
        filingIds: [rec.id],
        evidence: { rawFiled: rec.originalFiled, sourceIndex: rec.sourceIndex },
        recommendation: 'Quarantine invalid date from chronological sorting and flag for manual correction.',
      });
    } else if (rec.dateInfo.isNonIso) {
      pushAnomaly({
        code: 'NON_ISO_DATE_FORMAT',
        category: 'data_format',
        severity: 'medium',
        title: `Non-ISO date format in ${rec.id} ("${rec.originalFiled}")`,
        description: `${rec.id} (source index ${rec.sourceIndex}) uses ${rec.dateInfo.format} instead of standard YYYY-MM-DD.${rec.dateInfo.isAmbiguous ? ' Date is day/month ambiguous.' : ' Day > 12, so DD/MM/YYYY interpretation is unambiguous.'}`,
        filingIds: [rec.id],
        evidence: {
          sourceIndex: rec.sourceIndex,
          rawFiled: rec.originalFiled,
          detectedFormat: rec.dateInfo.format,
          normalizedIsoDate: rec.filedDate,
          isAmbiguous: rec.dateInfo.isAmbiguous,
        },
        recommendation:
          'Normalize strictly via DD/MM/YYYY parser to ISO YYYY-MM-DD while retaining original string.',
      });
    }
  }

  // --- G. Duplicate filings ---
  for (const group of duplicates?.duplicateGroups ?? []) {
    pushAnomaly({
      code: group.isConflicting ? 'CONFLICTING_DUPLICATE_ID' : 'DUPLICATE_FILING_ID',
      category: 'duplicates',
      severity: group.isConflicting ? 'critical' : 'high',
      title: group.isConflicting
        ? `Conflicting duplicate filing ID: ${group.id} (${group.count} records)`
        : `Duplicate filing ID: ${group.id} (${group.count} records)`,
      description: group.isConflicting
        ? `${group.id} appears ${group.count} times with conflicting values in: ${group.differingFields.join(', ')}.`
        : `${group.id} appears ${group.count} times with identical substantive figures (differing only in: ${group.differingFields.join(', ') || 'none'}).`,
      filingIds: [group.id],
      evidence: {
        occurrenceCount: group.count,
        isExactMatch: group.isExactMatch,
        differingFields: group.differingFields,
        occurrences: group.occurrences,
      },
      recommendation: group.isConflicting
        ? 'Require manual review before trusting either conflicting record.'
        : 'Keep one canonical record (prefer ISO date format) and exclude duplicates from calculations.',
    });
  }

  // --- H. Missing financial years ---
  if (missingYears?.missingAccountsYears?.length > 0) {
    for (const entry of missingYears.missingAccountsEntries) {
      pushAnomaly({
        code: 'MISSING_ACCOUNTS_FY',
        category: 'completeness',
        severity: 'high',
        title: `Missing Accounts filing for FY ${entry.financialYear}`,
        description: entry.note,
        filingIds: entry.eventsDuringFy.map((e) => e.id),
        financialYear: entry.financialYear,
        evidence: {
          missingFinancialYear: entry.financialYear,
          coveredRange: missingYears.coveredRange,
          corporateEventsFiledDuringYear: entry.eventsDuringFy,
        },
        recommendation:
          'Never substitute zero. Render an explicit gap/missing marker and skip single-year YoY across the gap.',
      });
    }
  }

  if (missingYears?.missingAnnualReturnYears?.length > 0) {
    pushAnomaly({
      code: 'MISSING_ANNUAL_RETURN_FYS',
      category: 'completeness',
      severity: 'medium',
      title: `Missing Annual return filings for ${missingYears.missingAnnualReturnYears.length} FY(s)`,
      description: `Annual return filings exist only for ${missingYears.presentAnnualReturnYears.join(', ')} and are missing for ${missingYears.missingAnnualReturnYears.join(', ')}.`,
      filingIds: normalizedRecords.filter((r) => !r.isDuplicate && r.form === 'Annual return').map((r) => r.id),
      evidence: {
        presentYears: missingYears.presentAnnualReturnYears,
        missingYears: missingYears.missingAnnualReturnYears,
      },
      recommendation:
        'Show shareholder count strictly for reported years; do not interpolate across missing years.',
    });
  }

  // --- I. Revised filings ---
  for (const rev of revisions?.revisionGroups ?? []) {
    pushAnomaly({
      code: 'REVISED_ACCOUNTS_FILING',
      category: 'revisions',
      severity: rev.isAmbiguousSameDate ? 'high' : 'medium',
      title: `Revised Accounts for FY ${rev.financialYear} (${rev.originalId} → ${rev.activeId})`,
      description: `${rev.activeId} supersedes ${rev.supersededIds.join(', ')} (${rev.daysBetweenOriginalAndRevision} days later). Revenue changed ${rev.delta.revenueLakhs >= 0 ? '+' : ''}${rev.delta.revenueLakhs} L (${rev.delta.revenuePct}%), profit changed ${rev.delta.profitLakhs >= 0 ? '+' : ''}${rev.delta.profitLakhs} L (${rev.delta.profitPct}%).`,
      filingIds: [...rev.supersededIds, rev.activeId],
      financialYear: rev.financialYear,
      evidence: {
        originalId: rev.originalId,
        originalFiledDate: rev.originalFiledDate,
        activeId: rev.activeId,
        activeFiledDate: rev.activeFiledDate,
        daysBetween: rev.daysBetweenOriginalAndRevision,
        delta: rev.delta,
        hasExplicitRevisedNote: rev.hasExplicitRevisedNote,
        isAmbiguousSameDate: rev.isAmbiguousSameDate,
      },
      recommendation:
        'Use the revised filing for active figures and keep the original linked as superseded history.',
    });
  }

  const severityOrder = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
  anomalies.sort((a, b) => (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9));

  const countsBySeverity = {
    critical: anomalies.filter((a) => a.severity === 'critical').length,
    high: anomalies.filter((a) => a.severity === 'high').length,
    medium: anomalies.filter((a) => a.severity === 'medium').length,
    low: anomalies.filter((a) => a.severity === 'low').length,
  };

  return {
    totalAnomalies: anomalies.length,
    countsBySeverity,
    anomalies,
  };
}

function timelineTieBreakRank(record) {
  if (record.form === 'Incorporation') return 0;
  if (record.form === 'Director left') return 1;
  if (record.form === 'Director joined') return 2;
  if (record.form === 'Accounts') return 3;
  if (record.form === 'Annual return') return 4;
  return 5;
}

/**
 * 7. generateCompanyTimeline()
 * - Sorts filings by normalized ISO filing date ascending.
 * - Preserves original date strings and format metadata.
 * - Flags contradictory dates (e.g., loan repaid before registered) and out-of-order source records.
 */
export function generateCompanyTimeline(records, options = {}) {
  const { includeDuplicates = false, includeSuperseded = true } = options;

  if (!Array.isArray(records)) {
    throw new TypeError('generateCompanyTimeline() expects an array of normalized records.');
  }

  // Identify contradictory loan dates across non-duplicate records
  const loanPairs = findLoanPairs(records);
  const contradictionFlagsById = new Map();
  for (const pair of loanPairs) {
    if (pair.isImpossibleOrder) {
      contradictionFlagsById.set(pair.repaid.id, {
        type: 'LOAN_REPAID_BEFORE_REGISTERED',
        severity: 'critical',
        relatedId: pair.registered.id,
        message: `Filed ${Math.abs(pair.daysBetween)} days BEFORE loan registration (${pair.registered.id} on ${pair.registered.filedDate}). Date is contradictory.`,
      });
      contradictionFlagsById.set(pair.registered.id, {
        type: 'LOAN_REPAID_BEFORE_REGISTERED',
        severity: 'critical',
        relatedId: pair.repaid.id,
        message: `Paired repayment (${pair.repaid.id} on ${pair.repaid.filedDate}) is dated ${Math.abs(pair.daysBetween)} days BEFORE this registration.`,
      });
    }
  }

  // Check which IDs were out of chronological order in the raw JSON array
  const rawOrder = [...records].sort((a, b) => a.sourceIndex - b.sourceIndex);
  const outOfSourceOrderIndices = new Set();
  let maxSeenTimestamp = -Infinity;
  for (const rec of rawOrder) {
    if (rec.filedDateTimestampUtc !== null) {
      if (rec.filedDateTimestampUtc < maxSeenTimestamp) {
        outOfSourceOrderIndices.add(rec.sourceIndex);
      } else {
        maxSeenTimestamp = rec.filedDateTimestampUtc;
      }
    }
  }

  const filtered = records.filter((r) => {
    if (!includeDuplicates && r.isDuplicate) return false;
    if (!includeSuperseded && r.isSuperseded) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    const aHasDate = a.filedDateTimestampUtc !== null;
    const bHasDate = b.filedDateTimestampUtc !== null;
    if (aHasDate && !bHasDate) return -1;
    if (!aHasDate && bHasDate) return 1;
    if (aHasDate && bHasDate && a.filedDateTimestampUtc !== b.filedDateTimestampUtc) {
      return a.filedDateTimestampUtc - b.filedDateTimestampUtc;
    }
    const rankDiff = timelineTieBreakRank(a) - timelineTieBreakRank(b);
    if (rankDiff !== 0) return rankDiff;
    return String(a.id ?? '').localeCompare(String(b.id ?? ''));
  });

  const dateCounts = new Map();
  for (const r of sorted) {
    if (r.filedDate) {
      dateCounts.set(r.filedDate, (dateCounts.get(r.filedDate) ?? 0) + 1);
    }
  }

  return sorted.map((record, timelineIndex) => {
    const contradiction = contradictionFlagsById.get(record.id) ?? null;
    const dateFlags = [];

    if (!record.dateInfo.isValid) {
      dateFlags.push({ type: 'INVALID_DATE', message: record.dateInfo.error });
    }
    if (record.dateInfo.isNonIso) {
      dateFlags.push({
        type: 'NON_ISO_DATE_FORMAT',
        message: `Original date "${record.originalFiled}" used ${record.dateInfo.format}.`,
      });
    }
    if (outOfSourceOrderIndices.has(record.sourceIndex)) {
      dateFlags.push({
        type: 'OUT_OF_SOURCE_ORDER',
        message: `Appeared out of chronological order at source index ${record.sourceIndex}.`,
      });
    }
    if (contradiction) {
      dateFlags.push(contradiction);
    }
    if (record.filedDate && dateCounts.get(record.filedDate) > 1) {
      dateFlags.push({
        type: 'SAME_DAY_FILING',
        message: `Multiple filings share filing date ${record.filedDate} (no intraday timestamp).`,
      });
    }

    return {
      timelineIndex,
      sourceIndex: record.sourceIndex,
      id: record.id,
      form: record.form,
      status: record.status,
      financialYear: record.financialYear,
      derivedEventFinancialYear: record.derivedEventFinancialYear,
      filedDate: record.filedDate,
      originalDate: record.originalFiled,
      originalDateFormat: record.filedDateFormat,
      hasContradictoryDate: Boolean(contradiction),
      isOutOfSourceOrder: outOfSourceOrderIndices.has(record.sourceIndex),
      dateFlags,
      details: {
        revenueLakhs: record.revenueLakhs,
        profitLakhs: record.profitLakhs,
        amountLakhs: record.amountLakhs,
        originalUnit: record.originalUnit,
        shareholders: record.original.shareholders ?? null,
        shares: record.original.shares ?? null,
        lender: record.original.lender ?? null,
        directorName: record.original.name ?? null,
        directors: record.original.directors ?? null,
        note: record.note,
      },
    };
  });
}

/**
 * Orchestrates the complete pipeline while keeping originalData and processedData strictly separated.
 */
export function processFilings(rawDataset, options = {}) {
  assertRawDataset(rawDataset);
  const originalData = deepFreeze(deepClone(rawDataset));

  const normalized = normalizeFinancialData(originalData);
  const duplicates = detectDuplicates(normalized.normalizedRecords);
  const missingYears = identifyMissingYears(duplicates.records);
  const revisions = handleRevisedFilings(duplicates.records);

  const incorporationRecord = duplicates.uniqueRecords.find((r) => r.form === 'Incorporation') ?? null;
  const metrics = calculateFinancialMetrics(revisions.activeAccounts, missingYears, {
    incorporationDate: incorporationRecord?.filedDate ?? null,
  });

  const anomalies = detectAnomalies(
    {
      normalizedRecords: revisions.records,
      duplicates,
      missingYears,
      revisions,
      metrics,
    },
    options.thresholds
  );

  const timeline = generateCompanyTimeline(revisions.records, options.timeline);

  return {
    metadata: {
      company: normalized.company,
      datasetNote: normalized.datasetNote,
      displayUnit: DISPLAY_UNIT,
      processedRecordCount: revisions.records.length,
      uniqueRecordCount: duplicates.uniqueRecords.length,
      activeAccountsCount: revisions.activeAccounts.length,
      duplicateRecordCount: duplicates.duplicateCount,
      supersededAccountsCount: revisions.historicalAccounts.length,
      missingAccountsYearCount: missingYears.missingAccountsYears.length,
      anomalyCount: anomalies.totalAnomalies,
    },
    originalData,
    processedData: {
      normalizedRecords: revisions.records,
      duplicates,
      missingYears,
      revisions,
      activeAccounts: revisions.activeAccounts,
      historicalAccounts: revisions.historicalAccounts,
      metrics,
      anomalies,
      timeline,
    },
  };
}
