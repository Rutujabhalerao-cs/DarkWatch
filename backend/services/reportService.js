function csvCell(value) {
  const text = String(value ?? "");
  const safeText = /^[\t\r\n ]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function formatFindings(findings, format) {
  if (format === "json") {
    return JSON.stringify(findings, null, 2);
  }
  const columns = [
    "id",
    "keyword",
    "source",
    "detected_at",
    "severity",
    "confidence",
    "snippet",
    "status",
  ];
  const rows = findings.map((finding) =>
    [
      finding.id,
      finding.keyword,
      finding.source,
      finding.detected_at,
      finding.severity,
      finding.confidence,
      finding.snippet,
      finding.status,
    ]
      .map(csvCell)
      .join(","),
  );
  return [columns.map(csvCell).join(","), ...rows].join("\r\n");
}

module.exports = { formatFindings };
