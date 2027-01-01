const test = require("node:test");
const assert = require("node:assert/strict");
const { formatFindings } = require("../services/reportService");

test("CSV reports neutralize spreadsheet formulas and escape quoted cells", () => {
  const csv = formatFindings(
    [{
      id: "finding-id",
      keyword: "=SUM(1,1)",
      source: "mock-source:forum",
      detected_at: "2026-01-01T00:00:00.000Z",
      severity: "low",
      confidence: "high",
      snippet: 'Contains "quoted" synthetic text.',
      status: "new",
    }],
    "csv",
  );

  assert.match(csv, /"'=SUM\(1,1\)"/);
  assert.match(csv, /""quoted""/);
});
