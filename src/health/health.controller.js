const logReadinessFailure = (error, requestId) => {
  console.error(JSON.stringify({
    level: "error",
    event: "health.database_check_failed",
    requestId: requestId ?? null,
    errorName: error?.name ?? "UnknownError",
    errorCode: typeof error?.code === "string" ? error.code : null,
  }));
};

export const createReadinessHandler = (database) => async (req, res) => {
  try {
    await database.$queryRaw`SELECT 1`;
    return res.status(200).json({ success: true, status: "ready" });
  } catch (error) {
    logReadinessFailure(error, req.requestId);
    return res.status(503).json({ success: false, status: "not_ready" });
  }
};
