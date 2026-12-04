import { prisma } from "../../config/prisma.js";

const registrationInclude = {
  trainingProgram: {
    select: {
      id: true,
      title: true,
      slug: true,
      price: true,
      currency: true,
      deliveryMode: true,
      location: true,
      startDate: true,
      endDate: true,
    },
  },

  ageAssessment: true,
  guardian: {
    select: {
      id: true,
      fullName: true,
      email: true,
      relationship: true,
      verificationStatus: true,
      verificationMethod: true,
      verifiedAt: true,
    },
  },
  payments: {
    select: {
      id: true,
      provider: true,
      reference: true,
      providerReference: true,
      amount: true,
      currency: true,
      status: true,
      paidAt: true,
      createdAt: true,
      refundReviewCases: {
        select: { status: true },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  },
};

export const createRegistration = async (data, tx = prisma) => {
  return tx.registration.create({
    data,
    include: registrationInclude,
  });
};

export const findRegistrationById = async (id, tx = prisma) => {
  return tx.registration.findUnique({
    where: { id },
    include: registrationInclude,
  });
};

export const lockRegistrationIdentity = (trainingProgramId, email, tx = prisma) =>
  tx.$queryRaw`WITH acquired AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtext(${trainingProgramId}), hashtext(${email}))) SELECT 1::int AS locked FROM acquired`;

export const findRegistrationByProgramAndEmail = async (
  trainingProgramId,
  email,
  tx = prisma,
) => tx.registration.findFirst({
  where: {
    trainingProgramId,
    email,
    status: { in: ["PENDING", "PAID"] },
  },
  orderBy: { createdAt: "desc" },
  include: registrationInclude,
});

export const findRegistrationHistoryByProgramAndEmail = (
  trainingProgramId,
  email,
  tx = prisma,
) => tx.registration.findMany({
  where: { trainingProgramId, email },
  orderBy: { createdAt: "desc" },
  include: registrationInclude,
});

export const findRegistrationByPaymentReference = async (
  reference,
  tx = prisma,
) => {
  return tx.registration.findFirst({
    where: {
      payments: {
        some: {
          reference,
        },
      },
    },
    include: registrationInclude,
  });
};

export const updateRegistration = async (id, data, tx = prisma) => {
  return tx.registration.update({
    where: { id },
    data,
    include: registrationInclude,
  });
};

export const updateRegistrationIfStatus = (id, status, data, tx = prisma) =>
  tx.registration.updateMany({
    where: { id, status },
    data,
  });

export const countRegistrations = async (where = {}, tx = prisma) => {
  return tx.registration.count({
    where,
  });
};

export const findRegistrations = async (
  { where = {}, skip = 0, take = 20 },
  tx = prisma,
) => {
  return tx.registration.findMany({
    where,
    skip,
    take,
    include: registrationInclude,
    orderBy: {
      createdAt: "desc",
    },
  });
};


export const findAgeAssessment = (registrationId, tx = prisma) =>
  tx.registrationAgeAssessment.findUnique({ where: { registrationId } });

export const createAgeAssessment = (data, tx = prisma) =>
  tx.registrationAgeAssessment.create({ data });

export const findGuardianByRegistration = (registrationId, tx = prisma) =>
  tx.registrationGuardian.findUnique({ where: { registrationId } });

export const createGuardian = (data, tx = prisma) =>
  tx.registrationGuardian.create({ data });

export const updateGuardian = (id, data, tx = prisma) =>
  tx.registrationGuardian.update({ where: { id }, data });

export const createGuardianChallenge = (data, tx = prisma) =>
  tx.guardianVerificationChallenge.create({ data });

export const findGuardianChallengeByTokenHash = (challengeTokenHash, tx = prisma) =>
  tx.guardianVerificationChallenge.findUnique({
    where: { challengeTokenHash },
    include: { guardian: { include: { registration: { include: { trainingProgram: true } } } } },
  });

export const incrementGuardianChallengeAttempts = (id, attempts, consume, tx = prisma) =>
  tx.guardianVerificationChallenge.updateMany({
    where: { id, attempts, consumedAt: null, expiresAt: { gt: new Date() } },
    data: { attempts: { increment: 1 }, ...(consume ? { consumedAt: new Date() } : {}) },
  });

export const consumeGuardianChallenge = (id, attempts, tx = prisma) =>
  tx.guardianVerificationChallenge.updateMany({
    where: { id, attempts, consumedAt: null, expiresAt: { gt: new Date() } },
    data: { consumedAt: new Date() },
  });

export const expireActiveGuardianChallenges = (guardianId, tx = prisma) =>
  tx.guardianVerificationChallenge.updateMany({
    where: { guardianId, consumedAt: null },
    data: { consumedAt: new Date() },
  });
