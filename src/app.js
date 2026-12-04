import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import trainingRouter from "./modules/training/trainingProgram.routes.js";
import trainingMediaRouter from "./modules/training/media/trainingMedia.routes.js";
import paymentRouter from "./modules/payment/payment.routes.js";
import paystackWebhookOperationsRouter from "./modules/payment/paystackWebhookOperations.routes.js";
import refundReviewCaseRouter from "./modules/payment/refundReviewCase.routes.js";
import authRouter from "./modules/auth/auth.route.js";
import registrationRouter from "./modules/registration/registration.routes.js";
import testimonialRouter from "./modules/testimonials/testimonial.routes.js";
import souvenirRouter from "./modules/souvenirs/souvenir.routes.js";
import workshopRouter from "./modules/workshops/workshop.routes.js";
import certificateRouter from "./modules/certificates/certificate.routes.js";
import siteContentRouter from "./modules/siteContent/siteContent.routes.js";
import legalDocumentRouter from "./modules/governance/legalDocuments/legalDocument.routes.js";
import privacyRequestRouter from "./modules/privacyRequests/privacyRequest.routes.js";
import emailOutboxOperationsRouter from "./modules/notifications/emailOutbox.operations.routes.js";
import { globalRateLimiter } from "./middlewares/rateLimitMiddleware.js";
import { createCsrfProtection } from "./middlewares/csrfMiddleware.js";
import { requestIdMiddleware } from "./middlewares/requestIdMiddleware.js";
import { errorMiddleware } from "./middlewares/errorMiddleware.js";
import { ForbiddenError } from "./classes/errorClasses.js";
import { prisma } from "./config/prisma.js";
import { createReadinessHandler } from "./health/health.controller.js";

const app = express();

app.set("trust proxy", 1);

// Establish a server-generated correlation ID before middleware that can fail.
app.use(requestIdMiddleware);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        frameSrc: ["'self'", "https://res.cloudinary.com"],
      },
    },
  }),
);

// CORS and cookie-authenticated request origin enforcement.
const configuredFrontendOrigins = (process.env.FRONTEND_URL ?? "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const allowedOrigins = new Set([
  ...configuredFrontendOrigins,
  "https://kpxacademy.com.ng",
  "https://www.kpxacademy.com.ng",
  "https://keplexregistration.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

console.log("[CORS] Allowed origins:", [...allowedOrigins]);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.has(origin)) return callback(null, true);
      // The rejected origin is intentionally not logged; it is caller input.
      return callback(new ForbiddenError("Origin is not allowed."));
    },
    credentials: true,
  }),
);

// CORS must run before rate limiting so browser clients can read 429 responses.
app.use(globalRateLimiter);

app.use(
  express.json({
    verify: (req, _res, buffer) => {
      req.rawBody = Buffer.from(buffer);
    },
  }),
);
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(createCsrfProtection(allowedOrigins));

// Liveness: confirms the HTTP process is running.
app.get("/health", (_req, res) => res.status(200).json({
  success: true,
  status: "alive",
  timestamp: new Date().toISOString(),
}));

// Readiness: confirms the API can reach its primary database.
app.get("/ready", createReadinessHandler(prisma));

// API ROUTES
app.use("/api/auth", authRouter);
app.use("/api/training", trainingRouter);
app.use("/api/training", trainingMediaRouter);
app.use("/api/registrations", registrationRouter);
app.use("/api/testimonial", testimonialRouter);
app.use("/api/souvenirs", souvenirRouter);
app.use("/api/workshops", workshopRouter);
app.use("/api/certificates", certificateRouter);
app.use("/api/payments", paymentRouter);
app.use("/api/payments", paystackWebhookOperationsRouter);
app.use("/api/refund-review-cases", refundReviewCaseRouter);
app.use("/api/site-content", siteContentRouter);
app.use("/api/legal-documents", legalDocumentRouter);
app.use("/api/privacy-requests", privacyRequestRouter);
app.use("/api/notifications", emailOutboxOperationsRouter);

app.use((_req, res) => res.status(404).json({
  success: false,
  message: "The requested resource could not be found.",
}));

app.use(errorMiddleware);

export { app };
