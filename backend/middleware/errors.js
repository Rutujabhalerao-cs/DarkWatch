function notFound(req, res) {
  res.status(404).json({ error: "Route not found." });
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body must contain valid JSON." });
  }
  if (error.name === "ZodError") {
    return res.status(400).json({
      error: "Invalid request.",
      details: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
  }
  if (error.status && Number.isInteger(error.status)) {
    return res.status(error.status).json({ error: error.message });
  }
  console.error("Unhandled API error:", error);
  return res.status(500).json({ error: "An unexpected server error occurred." });
}

module.exports = { notFound, errorHandler };
