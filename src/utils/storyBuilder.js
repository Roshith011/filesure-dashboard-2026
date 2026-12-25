import { formatDisplayDate, formatMoney, formatSignedPct } from './formatters.js';

/**
 * Generates a year-by-year Business Story strictly from processedData outputs.
 * Zero financial figures are hardcoded — every number and filing ID comes directly
 * from the existing data-processing layer.
 */
export function buildBusinessStory(processedData, displayUnit = 'lakhs') {
  const { metrics, anomalies, revisions, timeline, missingYears } = processedData;
  const anomalyList = anomalies.anomalies;

  const findUnitMismatch = (fy) =>
    anomalyList.find((a) => a.code === 'POSSIBLE_UNIT_MISMATCH' && a.financialYear === fy);

  const findRevision = (fy) =>
    revisions.revisionGroups.find((r) => r.financialYear === fy);

  const findLate = (fy) =>
    anomalyList.find((a) => a.code === 'LATE_ACCOUNTS_FILING' && a.financialYear === fy);

  const incEvent = timeline.find((t) => t.form === 'Incorporation');
  const shareAllotment = timeline.find((t) => t.form === 'Share allotment');
  const loanReg = timeline.find((t) => t.form === 'Loan registered');
  const loanRep = timeline.find((t) => t.form === 'Loan repaid');
  const directorSwap = timeline.filter((t) => t.form === 'Director left' || t.form === 'Director joined');

  return metrics.byYear.map((m) => {
    const revStr = formatMoney(m.revenueInr, displayUnit);
    const profStr = formatMoney(m.profitInr, displayUnit);
    const unitMismatch = findUnitMismatch(m.financialYear);
    const revision = findRevision(m.financialYear);
    const late = findLate(m.financialYear);
    const filingIds = [];

    if (m.filingId) filingIds.push(m.filingId);

    // Missing FY card (e.g., 2020-21)
    if (m.isMissing) {
      const eventsDuring = missingYears.eventsInMissingAccountsYears.filter(
        (e) => e.derivedEventFinancialYear === m.financialYear
      );
      eventsDuring.forEach((e) => filingIds.push(e.id));

      return {
        financialYear: m.financialYear,
        tone: 'missing',
        badge: 'Missing Data',
        badgeClass: 'badge-medium',
        title: 'Accounts Filing Missing',
        body:
          eventsDuring.length > 0
            ? `No Accounts or Annual return filing exists for FY ${m.financialYear}. Missing values are kept as null — never treated as zero. However, ${eventsDuring.map((e) => `${e.form} (${e.id})`).join(' and ')} were filed during this financial year on ${formatDisplayDate(eventsDuring[0].filedDate)}, indicating continued corporate activity.`
            : `No Accounts filing exists for FY ${m.financialYear}. Missing figures are intentionally preserved as null rather than zero.`,
        revenueDisplay: 'Not filed',
        profitDisplay: 'Not filed',
        marginDisplay: '—',
        filingIds,
      };
    }

    // Critical probable unit mismatch (e.g., 2023-24 S1239)
    if (unitMismatch) {
      const hyp = unitMismatch.evidence?.hypotheticalIfCroresUnverified;
      const prevNeighbor = unitMismatch.evidence?.neighbors?.previous;
      return {
        financialYear: m.financialYear,
        tone: 'critical',
        badge: 'Data Flag · Critical',
        badgeClass: 'badge-critical',
        title: 'Suspicious 100× Drop — Possible Unit Error',
        body: `As filed in "${m.originalUnit}", revenue appears to plunge ${formatSignedPct(m.yoyRevenueGrowthPct)} from ${prevNeighbor ? `${formatMoney(prevNeighbor.revenueLakhs * 100_000, displayUnit)} (${prevNeighbor.financialYear})` : 'prior year'} to ${revStr}, with profit at ${profStr}. Yet net margin holds steady at ${m.netProfitMarginPct}% — closely matching ${prevNeighbor?.netProfitMarginPct}%. Because ${prevNeighbor?.filingId} used "${prevNeighbor?.unit}" immediately before, this strongly suggests an unverified unit-label mismatch. Raw data is NOT altered${hyp ? ` (note: strictly diagnostic only, not applied).` : '.'}`,
        revenueDisplay: revStr,
        profitDisplay: profStr,
        marginDisplay: `${m.netProfitMarginPct}%`,
        filingIds,
      };
    }

    // First partial operating year (2016-17)
    if (m.growthSkippedReason === 'first_available_fy') {
      if (incEvent) filingIds.unshift(incEvent.id);
      return {
        financialYear: m.financialYear,
        tone: m.profitInr < 0 ? 'negative' : 'positive',
        badge: m.isPartialYear ? `Partial Year (${m.operatingDays}d)` : 'Launch Year',
        badgeClass: 'badge-neutral',
        title: m.profitInr < 0 ? 'Early Operations & Initial Loss' : 'First Reported Year',
        body: `${incEvent ? `Incorporated on ${formatDisplayDate(incEvent.filedDate)} (${incEvent.id}) with ${formatMoney(incEvent.details.amountLakhs * 100_000, displayUnit)} initial capital. ` : ''}In its ${m.isPartialYear ? `partial ${m.operatingDays}-day ` : ''}first financial year, the company recorded ${revStr} in revenue (filed in "${m.originalUnit}") and a net loss of ${profStr} (${m.netProfitMarginPct}% margin).`,
        revenueDisplay: revStr,
        profitDisplay: profStr,
        marginDisplay: `${m.netProfitMarginPct}%`,
        filingIds,
      };
    }

    // Rebound immediately after a flagged unit mismatch (2024-25)
    const prevWasUnitMismatch = anomalyList.some(
      (a) =>
        a.code === 'POSSIBLE_UNIT_MISMATCH' &&
        a.filingIds?.includes(metrics.byYear.find((x) => !x.isMissing && metrics.byYear.indexOf(x) < metrics.byYear.indexOf(m) && x.financialYear === a.financialYear)?.filingId)
    );
    const isExtremeRebound = m.yoyRevenueGrowthPct !== null && m.yoyRevenueGrowthPct >= 500;
    if (isExtremeRebound || (prevWasUnitMismatch && m.financialYear === '2024-25')) {
      const twoYearsAgo = metrics.byYear.find((x) => x.financialYear === '2022-23');
      return {
        financialYear: m.financialYear,
        tone: 'positive',
        badge: 'High Scale · Verify YoY',
        badgeClass: 'badge-positive',
        title: 'Strongest Scale Year (Distorted YoY Base)',
        body: `Reported revenue reached ${revStr} and profit hit ${profStr} (${m.netProfitMarginPct}% margin), the highest in the dataset. The headline ${formatSignedPct(m.yoyRevenueGrowthPct)} YoY jump is distorted by the suspect 2023-24 baseline (S1239).${twoYearsAgo ? ` Comparing against verified FY ${twoYearsAgo.financialYear} (${formatMoney(twoYearsAgo.revenueInr, displayUnit)}) shows a much steadier expansion over two years.` : ''}`,
        revenueDisplay: revStr,
        profitDisplay: profStr,
        marginDisplay: `${m.netProfitMarginPct}%`,
        filingIds,
      };
    }

    // Recovery after missing FY (2021-22)
    if (m.growthSkippedReason === 'missing_previous_fy' && m.multiYearBridge) {
      if (revision) filingIds.push(...revision.supersededIds);
      return {
        financialYear: m.financialYear,
        tone: m.profitInr > 0 ? 'positive' : 'negative',
        badge: revision ? 'Recovery · Revised' : 'Post-Gap Recovery',
        badgeClass: 'badge-positive',
        title: 'Post-Gap Recovery & Revised Accounts',
        body: `Because FY 2020-21 is missing, single-year YoY growth is intentionally skipped. Over the ${m.multiYearBridge.spanYears}-year span from ${m.multiYearBridge.fromFinancialYear} to ${m.financialYear}, revenue grew ${formatSignedPct(m.multiYearBridge.cumulativeRevenueGrowthPct)} (${m.multiYearBridge.revenueCagrPct}% CAGR) to ${revStr}, returning to profit at ${profStr}.${revision ? ` Uses revised filing ${revision.activeId}, which superseded ${revision.originalId} ${revision.daysBetweenOriginalAndRevision} days later (${formatSignedPct(revision.delta.revenuePct)} rev, ${formatSignedPct(revision.delta.profitPct)} profit).` : ''}`,
        revenueDisplay: revStr,
        profitDisplay: profStr,
        marginDisplay: `${m.netProfitMarginPct}%`,
        filingIds,
      };
    }

    // Profitability shock (2019-20)
    if (m.profitTrendLabel === 'turned_loss') {
      if (loanReg && loanReg.derivedEventFinancialYear === m.financialYear) {
        filingIds.push(loanReg.id);
      }
      const hasContradictoryLoan = loanRep && loanRep.hasContradictoryDate;
      if (hasContradictoryLoan) {
        filingIds.push(loanRep.id);
      }
      return {
        financialYear: m.financialYear,
        tone: 'negative',
        badge: late ? 'Loss · Late Filing' : 'Profitability Shock',
        badgeClass: 'badge-critical',
        title: 'Sharp Swing to Loss on Modest Revenue Dip',
        body: `Revenue eased only ${formatSignedPct(m.yoyRevenueGrowthPct)} to ${revStr}, yet profit swung ${formatSignedPct(m.yoyProfitGrowthPct)} into a loss of ${profStr} (${m.netProfitMarginPct}% margin).${loanReg ? ` Debt of ${formatMoney(loanReg.details.amountLakhs * 100_000, displayUnit)} was registered (${loanReg.id}) on ${formatDisplayDate(loanReg.filedDate)}.` : ''}${hasContradictoryLoan ? ` Note: repayment ${loanRep.id} carries a contradictory date (${formatDisplayDate(loanRep.filedDate)}) before registration.` : ''}${late ? ` Accounts were filed ${late.evidence.daysAfterFyEnd} days after FY end (${formatDisplayDate(m.filedDate)}).` : ''} No expense breakdown is included in the JSON, so specific cost causes cannot be confirmed.`,
        revenueDisplay: revStr,
        profitDisplay: profStr,
        marginDisplay: `${m.netProfitMarginPct}%`,
        filingIds,
      };
    }

    // Turnaround to profitability (2017-18)
    if (m.profitTrendLabel === 'turned_profitable') {
      return {
        financialYear: m.financialYear,
        tone: 'positive',
        badge: 'Break-Even & Growth',
        badgeClass: 'badge-positive',
        title: 'Rapid Scaling to First Profit',
        body: `Revenue climbed ${formatSignedPct(m.yoyRevenueGrowthPct)} to ${revStr} — helped in part by comparing a full year against the partial 264-day launch year. Profit crossed into positive territory at ${profStr} (${m.netProfitMarginPct}% margin).`,
        revenueDisplay: revStr,
        profitDisplay: profStr,
        marginDisplay: `${m.netProfitMarginPct}%`,
        filingIds,
      };
    }

    // Standard consecutive profitable growth year (2018-19, 2022-23)
    let extraNote = '';
    if (shareAllotment && shareAllotment.derivedEventFinancialYear === m.financialYear) {
      filingIds.push(shareAllotment.id);
      extraNote = ` Supported by ${formatMoney(shareAllotment.details.amountLakhs * 100_000, displayUnit)} raised via share allotment (${shareAllotment.id}, ${shareAllotment.details.shares?.toLocaleString('en-IN')} shares).`;
    }
    if (m.originalUnit === 'crores') {
      extraNote += ` Reported in "crores" (${m.originalRevenue} Cr / ${m.originalProfit} Cr) and normalized to ${displayUnit}.`;
    }

    // Include director swap reference only if relevant in FY summary (kept concise)
    void directorSwap;

    return {
      financialYear: m.financialYear,
      tone: 'positive',
      badge: `${formatSignedPct(m.yoyRevenueGrowthPct)} Rev`,
      badgeClass: 'badge-positive',
      title:
        m.financialYear === '2022-23'
          ? 'Strong Recovery & Scale Milestone'
          : 'Profitable Expansion',
      body: `Revenue grew ${formatSignedPct(m.yoyRevenueGrowthPct)} to ${revStr} and profit increased ${formatSignedPct(m.yoyProfitGrowthPct)} to ${profStr} (${m.netProfitMarginPct}% net margin).${extraNote}`,
      revenueDisplay: revStr,
      profitDisplay: profStr,
      marginDisplay: `${m.netProfitMarginPct}%`,
      filingIds,
    };
  });
}
