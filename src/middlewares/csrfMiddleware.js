import { ForbiddenError } from "../classes/errorClasses.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const ACCESS_COOKIE = "keplex_access_token";
const REFRESH_COOKIE = "keplex_refresh_token";

export const createCsrfProtection = (allowedOrigins) => (req, _res, next) => {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    return next();
  }

  // Explicit bearer credentials are not ambient browser credentials. Cookie
  // sessions, including refresh/logout, require a same-origin allowlisted Origin.
  if (req.headers.authorization?.startsWith("Bearer ")) {
    return next();
  }

  const hasAuthCookie = Boolean(
    req.cookies?.[ACCESS_COOKIE] || req.cookies?.[REFRESH_COOKIE],
  );

  if (!hasAuthCookie) {
    return next();
  }

  const origin = req.get?.("origin") ?? req.headers.origin;
  if (!origin || !allowedOrigins.has(origin)) {
    throw new ForbiddenError("A valid request Origin is required for cookie authentication.");
  }

  return next();
};
