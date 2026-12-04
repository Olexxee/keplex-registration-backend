import "dotenv/config";

const configuredFrontendOrigins = (process.env.FRONTEND_URL ?? "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

export const allowedOrigins = new Set([
  ...configuredFrontendOrigins,
  "https://kpxacademy.com.ng",
  "https://www.kpxacademy.com.ng",
  "https://keplexregistration.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);
