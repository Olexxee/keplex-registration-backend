import rateLimit from "express-rate-limit";

// Baseline per-IP protection for the full API. Public pages hydrate several
// independent read resources, so 20/min caused legitimate browsing to trip it.
export const globalRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
});

// Login remains substantially stricter than ordinary API traffic. This
// limiter is additional to the global limit and applies only to credential attempts.
export const authLoginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many login attempts. Please try again later.",
  },
});

export const privacyRequestRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many privacy requests from this connection. Please try again later.",
  },
});
