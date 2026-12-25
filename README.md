# FileSure — MCA Filings Business Story Dashboard

A financial intelligence web application that transforms fictional Indian company Ministry of Corporate Affairs (MCA) filings (`filings.json`) into a clear, auditable business story—without hiding missing years, duplicating filings, or silently altering suspicious figures.

> **Sample Data Notice:** *Tarangini Packaging Private Limited* and all figures in `filings.json` are fictional. The original JSON file is kept strictly unmodified and can be downloaded directly from the dashboard.

---

## Features

- **Company Overview:** Company identity, fictional/sample data badge, incorporation and latest filing dates, key totals (as stated), filing breakdown, detected issue counts, and a critical warnings banner.
- **Financial Performance (`₹ Lakhs` default):** Revenue Trend, Profit / Loss Trend, and Net Profit Margin charts (with `₹L` / `₹Cr` / `₹` display switcher), interactive financial-year selector, explicit missing-year gaps (`2020-21` is never plotted as zero or bridged across), and red highlighting for suspected unit mismatches (`S1239`).
- **Year-by-Year Business Story:** Dynamic narrative cards generated directly from processed filing outputs, covering initial partial-year losses, scaling, the `2019-20` swing to loss, missing `2020-21` filings, `2021-22` / `2022-23` recovery (including revised accounts), suspicious `2023-24` figures, and the `2024-25` rebound—with clickable evidence filing IDs.
- **Data Quality Center:** Prominent critical alert spotlight for `S1239` (possible 100× unit mismatch) and `S1190` vs `S1102` (loan repaid 204 days before registration), severity filter tabs (`All`, `Critical`, `High`, `Medium`, `Low`), expandable JSON evidence, and recommended handling.
- **Company Timeline:** Chronologically sorted history of incorporation, share allotment, loan registration/repayment, director changes, accounts, and annual returns, preserving raw filing dates and flagging contradictory or out-of-order entries.
- **Filings Explorer & Detail Modal:** Searchable, filterable ledger by filing type, financial year, duplicate visibility, and superseded-record visibility. Click any row to compare normalized metrics against the verbatim JSON record and linked anomalies.
- **Unmodified JSON Download:** Header button exports the exact original bytes of `filings.json`.
- **Responsive Design:** Adapts cleanly across desktop, tablet, and mobile viewports with a collapsible mobile navigation menu and horizontally scrollable tables.

---

## Technologies Used

- **UI Framework:** React 19
- **Build Tool:** Vite 8
- **Language:** JavaScript (ES Modules, zero-dependency data-processing layer)
- **Charts:** Recharts
- **Icons:** Lucide React
- **Styling:** Custom CSS design system (responsive grid/flex layout, tabular numerals)
- **Testing:** Node.js built-in test runner (`node:test` and `node:assert/strict`)

---

## Installation

### Prerequisites

- **Node.js** `>= 18` (tested on Node.js `v26.13.1`)
- **npm**

### Steps

```bash
git clone <your-repo-url>
cd "File-sure project"
npm install
```

> **Note for environments with custom/local root CA certificates:** If `npm install` reports `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, run it with your OS trust store enabled rather than disabling TLS verification:
>
> ```powershell
> $env:NODE_OPTIONS='--use-system-ca'; npm install
> ```

---

## Running Locally

Start the Vite development server:

```bash
npm run dev
```

Then open **http://localhost:5173/** in your browser.

### Additional Scripts

| Command | Description |
|---|---|
| `npm run analyze` | Runs the CLI data-processing report against `filings.json` |
| `npm run build` | Creates a production bundle in `dist/` |
| `npm run preview` | Previews the production build locally |

---

## Running Tests

Execute the automated unit and edge-case test suite (19 tests covering date parsing, unit conversion, deduplication, missing years, revisions, growth metrics, anomalies, timeline ordering, and edge cases):

```bash
npm test
```

---

## Data-Handling & Anomaly-Detection Approach

All processing lives in `src/data/` (`dateUtils.js`, `unitUtils.js`, `processFilings.js`) and is reused directly by both the CLI report and the React UI—no financial logic is duplicated in UI components.

1. **Strict Separation of Original vs Processed Data:** `filings.json` is never mutated. Every processed run clones and deep-freezes an `originalData` snapshot while attaching verbatim `original` objects to normalized records.
2. **Exact Monetary Unit Normalization:** Converts `rupees` (`×1`), `lakhs` (`×100,000`), and `crores` (`×10,000,000`) into exact INR using decimal string shifting (avoiding floating-point drift), alongside `₹ Lakhs` display values and raw unit preservation.
3. **Strict Date Normalization:** Accepts `YYYY-MM-DD` and `DD/MM/YYYY` with calendar validation (rejecting invalid dates such as `2021-02-30` or `29/02/2019`), flags non-ISO and day/month-ambiguous strings, and preserves raw date text.
4. **Duplicate Handling:** `detectDuplicates()` groups filings by `id`, distinguishes exact duplicates (`S1081`, differing only in date format) from conflicting duplicates, selects the ISO-formatted record as canonical, and prevents duplicates from double-counting financial totals.
5. **Missing Financial Years (No Zero Substitution):** `identifyMissingYears()` inserts explicit `missing` slots with `null` values (`2020-21`) instead of `0`. Recharts uses `connectNulls={false}` so trend lines visibly break across unfiled periods.
6. **Revised Filings Precedence:** `handleRevisedFilings()` promotes `S1171` as the active FY `2021-22` filing while preserving `S1166` as `superseded` historical data and computing exact revision deltas (`+₹10.00 L` revenue, `-₹1.70 L` profit, `49` days later).
7. **Honest Financial Metrics:** `calculateFinancialMetrics()` computes margins and single-year YoY growth only between consecutive filed years. Across missing `2020-21`, single-year YoY is skipped in favor of a 2-year bridge (`44.30%` CAGR). Loss-to-profit turnarounds use explicit trend labels (`turned_profitable`) instead of misleading negative percentage changes.
8. **Non-Destructive Anomaly Detection:** `detectAnomalies()` flags issues with `autoCorrected: false`, full `filingIds`, structured JSON `evidence`, severity ratings, and recommended handling—including:
   - `POSSIBLE_UNIT_MISMATCH` (`S1239` labeled `lakhs` after `S1204` in `crores`; steady `8.46% → 8.64% → 9.10%` net margin despite ~100× drop/rebound).
   - `LOAN_REPAID_BEFORE_REGISTERED` (`S1190` dated `204` days before `S1102`).
   - Extreme revenue swings, rapid early-stage scaling (noting the `264`-day partial FY `2016-17`), FY `2019-20` loss swing, late filing (`S1129`, `287` days after FY end), out-of-order source array entries, non-ISO dates, duplicates, missing FYs, and revisions.

---

## Project Structure

```text
File-sure project/
├── filings.json                       # Original unmodified source dataset
├── index.html                         # Vite entry HTML
├── package.json                       # Scripts and dependencies
├── vite.config.js                     # Vite configuration
├── scripts/
│   └── run-analysis.js                # CLI data-processing report
├── src/
│   ├── main.jsx                       # React entry point
│   ├── App.jsx                        # App orchestration, modal, JSON download
│   ├── index.css                      # Design system & responsive styles
│   ├── data/                          # Reusable processing layer (zero deps)
│   │   ├── dateUtils.js
│   │   ├── unitUtils.js
│   │   └── processFilings.js
│   ├── utils/
│   │   ├── formatters.js              # Display formatters wrapping unitUtils
│   │   └── storyBuilder.js            # Dynamic Business Story generator
│   └── components/
│       ├── ErrorBoundary.jsx
│       ├── Header.jsx
│       ├── CompanyOverview.jsx
│       ├── FinancialPerformance.jsx
│       ├── BusinessStory.jsx
│       ├── DataQualityCenter.jsx
│       ├── CompanyTimeline.jsx
│       ├── FilingsExplorer.jsx
│       └── FilingDetailModal.jsx
└── tests/
    └── processFilings.test.js         # 19 automated tests
```
