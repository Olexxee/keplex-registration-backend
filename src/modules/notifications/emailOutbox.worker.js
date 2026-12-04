import { prisma } from "../../config/prisma.js";
import { summarizeEmailDeliveryError, getEmailRetryDelayMs } from "./emailOutbox.errors.js";
import * as certificateDb from "../certificates/certificate.db.js";
import {
  CERTIFICATE_TEMPLATE_VERSION,
  createCertificatePdf,
  downloadCertificateDocument,
  isCertificateDocumentCurrent,
  uploadCertificateDocument,
} from "../certificates/certificate.document.js";
import { sendCertificateEmail } from "../certificates/certificate.email.js";
import * as outboxDb from "./emailOutbox.db.js";
import { sendTrainingTelegramAccessEmail, sendWorkshopBookingNotification, sendWorkshopBookingAccessCodeEmail, sendSouvenirNotificationEmail, sendGuardianVerificationEmail } from "./emailOutbox.email.js";

const POLL_INTERVAL_MS = Math.max(1000, Number(process.env.EMAIL_OUTBOX_POLL_INTERVAL_MS) || 5000);
const MAX_ATTEMPTS = Math.max(1, Number(process.env.EMAIL_OUTBOX_MAX_ATTEMPTS) || 8);
const ADVISORY_LOCK_NAMESPACE = 26111117;
const ADVISORY_LOCK_RESOURCE = 1;
let timer = null;
let isPolling = false;
let stopped = false;
const workerHealth = {
  enabled: false,
  reason: "not_started",
  startedAt: null,
  lastPollAt: null,
  lastJobAt: null,
  lastFailureAt: null,
  lastFailureName: null,
};

export const getEmailOutboxWorkerStatus = () => ({
  enabled: workerHealth.enabled,
  running: Boolean(timer),
  polling: isPolling,
  reason: workerHealth.reason,
  startedAt: workerHealth.startedAt?.toISOString() ?? null,
  lastPollAt: workerHealth.lastPollAt?.toISOString() ?? null,
  lastJobAt: workerHealth.lastJobAt?.toISOString() ?? null,
  lastFailureAt: workerHealth.lastFailureAt?.toISOString() ?? null,
  lastFailureName: workerHealth.lastFailureName,
  pollIntervalMs: POLL_INTERVAL_MS,
  maxAttempts: MAX_ATTEMPTS,
});

const processOne = async () => prisma.$transaction(async (tx) => {
  const lockRows = await tx.$queryRaw`
    SELECT pg_try_advisory_xact_lock(${ADVISORY_LOCK_NAMESPACE}::integer, ${ADVISORY_LOCK_RESOURCE}::integer) AS "locked"
  `;
  if (!lockRows[0]?.locked) return false;

  const job = await outboxDb.claimNextEmail(tx);
  if (!job) return false;

  let certificate = null;
  try {
    let result;
    if (job.type === "GUARDIAN_VERIFICATION") {
      if (!job.payload.expiresAt || new Date(job.payload.expiresAt) <= new Date()) {
        const error = new Error("Guardian verification code expired before delivery.");
        error.permanent = true;
        throw error;
      }
      result = await sendGuardianVerificationEmail({ id: job.id, ...job.payload });
    } else if (job.type === "TRAINING_TELEGRAM_ACCESS") {
      result = await sendTrainingTelegramAccessEmail({ id: job.id, ...job.payload });
    } else if (job.type === "WORKSHOP_BOOKING_NOTIFICATION") {
      result = await sendWorkshopBookingNotification({ id: job.id, ...job.payload });
    } else if (job.type === "SOUVENIR_NOTIFICATION") {
      if (job.payload.notificationType === "GUEST_ACCESS_CODE"
        && (!job.payload.expiresAt || new Date(job.payload.expiresAt) <= new Date())) {
        const error = new Error("Souvenir enquiry verification code expired before delivery.");
        error.permanent = true;
        throw error;
      }
      result = await sendSouvenirNotificationEmail({ id: job.id, ...job.payload });
    } else if (job.type === "WORKSHOP_BOOKING_ACCESS_CODE") {
      if (!job.payload.expiresAt || new Date(job.payload.expiresAt) <= new Date()) {
        const error = new Error("Workshop verification code expired before delivery.");
        error.permanent = true;
        throw error;
      }
      result = await sendWorkshopBookingAccessCodeEmail({ id: job.id, ...job.payload });
    } else if (job.type === "CERTIFICATE_DELIVERY") {
      if (!job.certificateId) {
        const error = new Error("Certificate delivery job has no certificate reference.");
        error.permanent = true;
        throw error;
      }
      // Serialize delivery against revocation. If revocation commits first,
      // this lock makes the worker observe REVOKED and decline the send.
      const certificateLock = await tx.$queryRaw`
        SELECT "id" FROM "Certificate" WHERE "id" = ${job.certificateId} FOR UPDATE
      `;
      if (!certificateLock.length) {
        const error = new Error("Certificate delivery job references a missing certificate.");
        error.permanent = true;
        throw error;
      }

      certificate = await certificateDb.findCertificateById(job.certificateId, tx);
      if (!certificate) {
        const error = new Error("Certificate delivery job references a missing certificate.");
        error.permanent = true;
        throw error;
      }
      if (certificate.status !== "ISSUED") {
        const error = new Error("A revoked certificate cannot be emailed.");
        error.permanent = true;
        throw error;
      }

      let pdfBuffer;
      if (!isCertificateDocumentCurrent(certificate)) {
        // Upgrade legacy stored PDFs at the point of an explicit delivery.
        // Preserve the issued identity and original issue date; only the
        // document artwork/template version changes.
        pdfBuffer = await createCertificatePdf({
          studentName: certificate.studentName,
          trainingProgramTitle: certificate.trainingProgramTitle,
          certificateNumber: certificate.certificateNumber,
          issuedAt: certificate.issuedAt,
        });
        const refreshedDocument = await uploadCertificateDocument(
          pdfBuffer,
          certificate.certificateNumber,
        );
        await certificateDb.updateCertificate(certificate.id, {
          documentUrl: refreshedDocument.url,
          documentPublicId: refreshedDocument.publicId,
          documentTemplateVersion: CERTIFICATE_TEMPLATE_VERSION,
        }, tx);
        certificate = {
          ...certificate,
          documentUrl: refreshedDocument.url,
          documentPublicId: refreshedDocument.publicId,
          documentTemplateVersion: CERTIFICATE_TEMPLATE_VERSION,
        };
      } else {
        pdfBuffer = await downloadCertificateDocument(certificate);
      }
      result = await sendCertificateEmail({
        certificate,
        pdfBuffer,
        idempotencyKey: `certificate-email-${job.id}`,
      });
      await certificateDb.updateCertificate(certificate.id, {
        emailSentAt: new Date(),
        lastEmailError: null,
      }, tx);
    } else {
      const error = new Error(`Unsupported email outbox type: ${job.type}`);
      error.permanent = true;
      throw error;
    }

    if (job.type === "WORKSHOP_BOOKING_ACCESS_CODE" || job.type === "SOUVENIR_NOTIFICATION" || job.type === "GUARDIAN_VERIFICATION") {
      // Guest access URLs are bearer credentials. Erase the queued payload after successful delivery.
      await tx.emailOutbox.update({ where: { id: job.id }, data: { payload: {} } });
    }
    await outboxDb.markEmailSent(job.id, result.id ?? null, tx);
  } catch (error) {
    const message = summarizeEmailDeliveryError(error);
    if (certificate) {
      await certificateDb.updateCertificate(certificate.id, {
        lastEmailError: message.slice(0, 1000),
      }, tx);
    }

    workerHealth.lastFailureAt = new Date();
    workerHealth.lastFailureName = typeof error?.name === "string" ? error.name : "UnknownError";

    if (error?.permanent || job.attempts >= MAX_ATTEMPTS) {
      if (job.type === "WORKSHOP_BOOKING_ACCESS_CODE" || job.type === "SOUVENIR_NOTIFICATION" || job.type === "GUARDIAN_VERIFICATION") {
        // Never retain one-time codes or guest bearer URLs after a job is terminal.
        await tx.emailOutbox.update({ where: { id: job.id }, data: { payload: {} } });
      }
      await outboxDb.markEmailDead(job.id, message, tx);
      console.error("[EmailOutbox] Job moved to DEAD", { jobId: job.id, attempts: job.attempts, error: message });
    } else {
      await outboxDb.scheduleEmailRetry(job.id, new Date(Date.now() + getEmailRetryDelayMs(job.attempts)), message, tx);
      console.error("[EmailOutbox] Delivery failed; retry scheduled", { jobId: job.id, attempt: job.attempts, error: message });
    }
  }
  return true;
}, {
  maxWait: 10000,
  // Certificate retrieval plus Resend's bounded internal retries can take
  // longer than ordinary notification sends. The transaction-level advisory
  // lock is deliberately held through delivery to serialize all workers.
  timeout: 120000,
});

const poll = async () => {
  if (isPolling || stopped) return;
  isPolling = true;
  workerHealth.lastPollAt = new Date();
  try {
    // One job per poll. The PostgreSQL advisory lock serializes delivery even
    // when multiple app processes are connected to the same database.
    const processed = await processOne();
    if (processed) workerHealth.lastJobAt = new Date();
  } catch (error) {
    workerHealth.lastFailureAt = new Date();
    workerHealth.lastFailureName = typeof error?.name === "string" ? error.name : "UnknownError";
    console.error("[EmailOutbox] Worker poll failed", {
      errorName: workerHealth.lastFailureName,
      errorCode: typeof error?.code === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(error.code) ? error.code : null,
    });
  } finally {
    isPolling = false;
  }
};

export const startEmailOutboxWorker = () => {
  if (timer) return;
  if (process.env.EMAIL_OUTBOX_WORKER_ENABLED?.trim().toLowerCase() !== "true") {
    workerHealth.enabled = false;
    workerHealth.reason = "disabled_by_configuration";
    console.info("[EmailOutbox] Worker disabled. Set EMAIL_OUTBOX_WORKER_ENABLED=true on the delivery host.");
    return;
  }
  if (!process.env.RESEND_API_KEY || !(process.env.TRANSACTIONAL_FROM_EMAIL || process.env.CERTIFICATE_FROM_EMAIL)) {
    workerHealth.enabled = false;
    workerHealth.reason = "missing_provider_configuration";
    console.warn("[EmailOutbox] Worker not started: Resend credentials/sender are missing.");
    return;
  }
  stopped = false;
  workerHealth.enabled = true;
  workerHealth.reason = null;
  workerHealth.startedAt = new Date();
  console.log(`[EmailOutbox] Worker started (poll interval: ${POLL_INTERVAL_MS}ms)`);
  void poll();
  timer = setInterval(() => void poll(), POLL_INTERVAL_MS);
  timer.unref?.();
};

export const stopEmailOutboxWorker = async () => {
  stopped = true;
  workerHealth.enabled = false;
  workerHealth.reason = "stopped";
  if (timer) clearInterval(timer);
  timer = null;
  while (isPolling) await new Promise((resolve) => setTimeout(resolve, 50));
};
