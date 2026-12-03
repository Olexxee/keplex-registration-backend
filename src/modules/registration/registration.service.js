import crypto from "node:crypto";
import { scryptSync, timingSafeEqual } from "node:crypto";
import { prisma } from "../../config/prisma.js";
import * as governanceDb from "../governance/governance.db.js";
import * as emailOutboxService from "../notifications/emailOutbox.service.js";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../../classes/errorClasses.js";
import * as registrationDb from "./registration.db.js";

const normalizeEmail = (email) => email.trim().toLowerCase();

const ensureProgramCanAcceptRegistration = (program) => {
  if (!program) {
    throw new NotFoundError("Training program not found");
  }

  if (!program.active) {
    throw new BadRequestError(
      "This training program is not currently available for registration",
    );
  }

  if (
    program.registrationDeadline &&
    new Date() > new Date(program.registrationDeadline)
  ) {
    throw new BadRequestError(
      "Registration for this training program has closed",
    );
  }
};

const ensureCapacityAvailable = async (trainingProgramId, capacity, tx) => {
  if (capacity === null || capacity === undefined) {
    return;
  }

  const paidCount = await tx.registration.count({
    where: {
      trainingProgramId,
      status: "PAID",
    },
  });

  if (paidCount >= capacity) {
    throw new BadRequestError("This training program is already full");
  }
};

const isMinorAgeBand = (ageBand) =>
  ageBand === "UNDER_13" || ageBand === "AGE_13_TO_17";

const hashVerificationCode = (code, salt = crypto.randomBytes(16).toString("hex")) => ({
  salt,
  hash: scryptSync(code, salt, 32).toString("hex"),
});

const verifyVerificationCode = (code, encodedHash) => {
  const [salt, expectedHex] = String(encodedHash || "").split(":");
  if (!salt || !/^[a-f0-9]{64}$/i.test(expectedHex || "")) return false;
  const actual = scryptSync(code, salt, 32);
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};

const buildGuardianChallenge = () => {
  const verificationToken = crypto.randomBytes(32).toString("hex");
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const tokenHash = crypto.createHash("sha256").update(verificationToken).digest("hex");
  const codeHash = hashVerificationCode(code);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  return { verificationToken, tokenHash, code, codeHash: `${codeHash.salt}:${codeHash.hash}`, expiresAt };
};

export const prepareRegistration = async ({
  name,
  email,
  trainingProgramId,
  ageBand,
  ageDeclaredBy = "STUDENT",
  guardian,
}) => {
  const normalizedName = name.trim();
  const normalizedEmail = normalizeEmail(email);
  const minor = isMinorAgeBand(ageBand);

  if (!["UNDER_13", "AGE_13_TO_17", "AGE_18_PLUS"].includes(ageBand)) {
    throw new BadRequestError("A valid age-band declaration is required");
  }
  if (minor && (!guardian?.fullName || !guardian?.email || !guardian?.relationship)) {
    throw new BadRequestError("Guardian name, email and relationship are required for students under 18");
  }
  if (!minor && guardian) {
    throw new BadRequestError("Guardian details must only be supplied for students under 18");
  }

  return prisma.$transaction(async (tx) => {
    const program = await tx.trainingProgram.findUnique({ where: { id: trainingProgramId } });
    ensureProgramCanAcceptRegistration(program);

    let registration = await registrationDb.findRegistrationByProgramAndEmail(
      trainingProgramId,
      normalizedEmail,
      tx,
    );

    if (registration?.status === "PAID") {
      throw new ConflictError("You are already registered for this training program");
    }
    if (registration?.status === "CANCELLED" || registration?.status === "EXPIRED") {
      throw new ConflictError("This registration cannot be reused");
    }

    if (!registration) {
      await ensureCapacityAvailable(trainingProgramId, program.capacity, tx);
      registration = await registrationDb.createRegistration({
        name: normalizedName,
        email: normalizedEmail,
        trainingProgramId,
        status: "PENDING",
      }, tx);
    }

    let ageAssessment = await registrationDb.findAgeAssessment(registration.id, tx);
    if (ageAssessment && ageAssessment.ageBand !== ageBand) {
      throw new ConflictError("The age band on this registration cannot be changed. Contact the academy for assistance.");
    }
    if (!ageAssessment) {
      ageAssessment = await registrationDb.createAgeAssessment({
        registrationId: registration.id,
        ageBand,
        declaredBy: ageDeclaredBy,
        assessmentMethod: "SELF_DECLARATION",
        assessmentVersion: "1",
        reviewStatus: "DECLARED",
      }, tx);
    }

    if (!minor) {
      const refreshed = await registrationDb.findRegistrationById(registration.id, tx);
      return {
        registration: refreshed,
        guardianVerificationRequired: false,
      };
    }

    const guardianName = guardian.fullName.trim();
    const guardianEmail = normalizeEmail(guardian.email);
    let guardianRecord = await registrationDb.findGuardianByRegistration(registration.id, tx);

    if (guardianRecord) {
      if (
        guardianRecord.email !== guardianEmail ||
        guardianRecord.fullName.trim().toLowerCase() !== guardianName.toLowerCase() ||
        guardianRecord.relationship !== guardian.relationship
      ) {
        throw new ConflictError("A guardian is already associated with this registration. Contact the academy if the details need correction.");
      }
    } else {
      guardianRecord = await registrationDb.createGuardian({
        registrationId: registration.id,
        fullName: guardianName,
        email: guardianEmail,
        relationship: guardian.relationship,
        verificationStatus: "NOT_STARTED",
      }, tx);
    }

    const authorizationDocument = await governanceDb.findPublishedGuardianAuthorizationDocument(tx);
    if (!authorizationDocument) {
      throw new ConflictError("Guardian authorization is temporarily unavailable. The academy must publish its current guardian authorization notice before under-18 checkout can continue.");
    }

    const latestAuthorization = await governanceDb.findLatestGuardianAuthorizationEvent(
      registration.id,
      guardianRecord.id,
      tx,
    );

    if (
      guardianRecord.verificationStatus === "VERIFIED" &&
      latestAuthorization?.eventType === "GRANTED" &&
      latestAuthorization.legalDocumentId === authorizationDocument.id
    ) {
      const refreshed = await registrationDb.findRegistrationById(registration.id, tx);
      return {
        registration: refreshed,
        guardianVerificationRequired: false,
      };
    }

    if (guardianRecord.verificationStatus !== "PENDING") {
      guardianRecord = await registrationDb.updateGuardian(guardianRecord.id, {
        verificationStatus: "PENDING",
        verificationMethod: "EMAIL_CHALLENGE",
        verificationRequestedAt: new Date(),
        verificationExpiresAt: null,
        verifiedAt: null,
      }, tx);
    }

    await registrationDb.expireActiveGuardianChallenges(guardianRecord.id, tx);
    await tx.emailOutbox.updateMany({
      where: {
        registrationId: registration.id,
        type: "GUARDIAN_VERIFICATION",
        status: "PENDING",
      },
      data: { status: "DEAD", payload: {}, lastError: "Superseded by a newer guardian verification challenge." },
    });

    const challenge = buildGuardianChallenge();
    const createdChallenge = await registrationDb.createGuardianChallenge({
      guardianId: guardianRecord.id,
      challengeTokenHash: challenge.tokenHash,
      codeHash: challenge.codeHash,
      expiresAt: challenge.expiresAt,
    }, tx);

    await emailOutboxService.enqueueGuardianVerificationEmail(registration.id, {
      challengeId: createdChallenge.id,
      guardianName: guardianRecord.fullName,
      guardianEmail: guardianRecord.email,
      studentName: registration.name,
      programTitle: program.title,
      code: challenge.code,
      expiresAt: challenge.expiresAt.toISOString(),
      expiresInMinutes: 10,
    }, tx);

    const refreshed = await registrationDb.findRegistrationById(registration.id, tx);
    return {
      registration: refreshed,
      guardianVerificationRequired: true,
      verificationToken: challenge.verificationToken,
      expiresAt: challenge.expiresAt,
    };
  }, { maxWait: 10000, timeout: 20000 });
};

export const getGuardianAuthorizationDocument = async () => {
  const document = await governanceDb.findPublishedGuardianAuthorizationDocument();
  if (!document) {
    throw new NotFoundError("The guardian authorization notice is not currently published");
  }
  return document;
};

export const verifyGuardianAuthorization = async ({
  verificationToken,
  code,
  guardianAuthorizationDocumentId,
  authorizationAccepted,
}) => {
  if (authorizationAccepted !== true) {
    throw new BadRequestError("The guardian must affirmatively accept the guardian authorization notice");
  }

  const tokenHash = crypto.createHash("sha256").update(verificationToken).digest("hex");
  const result = await prisma.$transaction(async (tx) => {
    const challenge = await registrationDb.findGuardianChallengeByTokenHash(tokenHash, tx);
    if (!challenge || challenge.consumedAt || challenge.expiresAt <= new Date() || challenge.attempts >= 5) {
      return { error: "This guardian verification request is invalid or has expired. Request a new code." };
    }

    const document = await governanceDb.findPublishedGuardianAuthorizationDocumentById(
      guardianAuthorizationDocumentId,
      tx,
    );
    if (!document) {
      return { error: "The guardian authorization notice has changed or is no longer published. Reload the notice and try again." };
    }

    if (!verifyVerificationCode(code, challenge.codeHash)) {
      const attempts = challenge.attempts + 1;
      await registrationDb.incrementGuardianChallengeAttempts(
        challenge.id,
        challenge.attempts,
        attempts >= 5,
        tx,
      );
      return {
        error: attempts >= 5
          ? "Too many incorrect codes. Request a new verification code."
          : "The verification code is incorrect.",
      };
    }

    const consumed = await registrationDb.consumeGuardianChallenge(challenge.id, challenge.attempts, tx);
    if (consumed.count !== 1) {
      return { error: "This verification code has already been used or expired. Request a new code." };
    }

    await registrationDb.updateGuardian(challenge.guardianId, {
      verificationStatus: "VERIFIED",
      verificationMethod: "EMAIL_CHALLENGE",
      verifiedAt: new Date(),
      verificationExpiresAt: null,
    }, tx);

    await governanceDb.createGuardianAuthorizationEvent({
      registrationId: challenge.guardian.registrationId,
      legalDocumentId: document.id,
      guardianId: challenge.guardianId,
      purpose: "GUARDIAN_AUTHORIZATION",
      eventType: "GRANTED",
      actorType: "GUARDIAN",
      actorNameSnapshot: challenge.guardian.fullName,
      actorEmailSnapshot: challenge.guardian.email,
      capturedAt: new Date(),
      captureMethod: "EMAIL_CHALLENGE",
      source: "registration.guardian-verification",
      evidenceMetadata: {
        documentVersion: document.version,
        documentContentHash: document.contentHash,
        challengeId: challenge.id,
      },
      idempotencyKey: `guardian-authorization:${challenge.id}`,
    }, tx);

    return { verified: true, registrationId: challenge.guardian.registrationId };
  }, { maxWait: 10000, timeout: 20000 });

  if (result.error) throw new BadRequestError(result.error);
  return result;
};

export const getRegistrationById = async (id) => {
  const registration = await registrationDb.findRegistrationById(id);

  if (!registration) {
    throw new NotFoundError("Registration not found");
  }

  return registration;
};

export const getRegistrationByPaymentReference = async (reference) => {
  const registration =
    await registrationDb.findRegistrationByPaymentReference(reference);

  if (!registration) {
    throw new NotFoundError("Registration not found");
  }

  return registration;
};

export const cancelRegistration = async (id) => {
  const registration = await registrationDb.findRegistrationById(id);

  if (!registration) {
    throw new NotFoundError("Registration not found");
  }

  if (registration.status === "PAID") {
    throw new BadRequestError(
      "A paid registration cannot be cancelled through this endpoint",
    );
  }

  if (registration.status === "CANCELLED") {
    return registration;
  }

  return registrationDb.updateRegistration(id, {
    status: "CANCELLED",
  });
};

export const listRegistrations = async ({
  page = 1,
  limit = 20,
  status,
  trainingProgramId,
  email,
}) => {
  const where = {};

  if (status) {
    where.status = status;
  }

  if (trainingProgramId) {
    where.trainingProgramId = trainingProgramId;
  }

  if (email) {
    where.email = normalizeEmail(email);
  }

  const skip = (page - 1) * limit;

  const [registrations, total] = await Promise.all([
    registrationDb.findRegistrations({
      where,
      skip,
      take: limit,
    }),

    registrationDb.countRegistrations(where),
  ]);

  return {
    registrations,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const markRegistrationPaid = async (registrationId, tx = prisma) => {
  const registration = await registrationDb.findRegistrationById(
    registrationId,
    tx,
  );

  if (!registration) {
    throw new NotFoundError("Registration not found");
  }

  if (registration.status === "CANCELLED") {
    throw new BadRequestError(
      "A cancelled registration cannot be marked as paid",
    );
  }

  if (registration.status === "PAID") {
    return registration;
  }

  return registrationDb.updateRegistration(
    registrationId,
    {
      status: "PAID",
    },
    tx,
  );
};

export const markRegistrationPending = async (registrationId, tx = prisma) => {
  const registration = await registrationDb.findRegistrationById(
    registrationId,
    tx,
  );

  if (!registration) {
    throw new NotFoundError("Registration not found");
  }

  if (registration.status === "CANCELLED") {
    throw new BadRequestError(
      "A cancelled registration cannot be moved back to pending",
    );
  }

  return registrationDb.updateRegistration(
    registrationId,
    {
      status: "PENDING",
    },
    tx,
  );
};