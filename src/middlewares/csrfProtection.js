import { ForbiddenError } from "../classes/errorClasses.js";
import { allowedOrigins } from "../config/allowedOrigins.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const AUTH_COOKIE_NAMES = ["keplex_access_token", "keplex_refresh_token"];

const getRequestOrigin = (req) => {
  const origin = req.headers.origin;
  if (origin) {
    try {
      return new URL(origin).origin;
    } catch {
      return null;
    }
  }

  const referer = req.headers.referer;
  if (!referer) return null;

  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
};

export const csrfProtection = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();

  const hasAuthCookie = AUTH_COOKIE_NAMES.some((name) => Boolean(req.cookies?.[name]));
  const isAuthCookieEndpoint =
    /^\/api\/auth\/(login|refresh|logout)\/?$/.test(req.path);

  // Bearer-only API clients do not rely on ambient browser cookies. Browser
  // cookie-authenticated mutations and auth-cookie issuance/removal do.
  if (!hasAuthCookie && !isAuthCookieEndpoint) return next();

  const requestOrigin = getRequestOrigin(req);
  if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
    throw new ForbiddenError("Request origin could not be verified.");
  }

  return next();
};
