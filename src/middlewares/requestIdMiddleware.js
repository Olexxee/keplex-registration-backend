import { randomUUID } from "node:crypto";

export const requestIdMiddleware = (req, res, next) => {
  // Always generate our own identifier. Do not trust caller-supplied IDs as
  // they can collide, contain control characters, or be used to forge logs.
  const requestId = randomUUID();
  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  return next();
};
