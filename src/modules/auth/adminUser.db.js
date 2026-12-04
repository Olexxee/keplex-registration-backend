import { prisma } from "../../config/prisma.js";

export const createAdminUser = async (data, tx = prisma) => {
  return tx.adminUser.create({
    data,
  });
};

export const findAdminUserById = async (id, tx = prisma) => {
  return tx.adminUser.findUnique({
    where: { id },
  });
};

export const findAdminUserByEmail = async (email, tx = prisma) => {
  return tx.adminUser.findUnique({
    where: {
      email: email.toLowerCase(),
    },
  });
};

export const updateAdminUser = async (id, data, tx = prisma) => {
  return tx.adminUser.update({
    where: { id },
    data,
  });
};

export const createAdminSession = async (data, tx = prisma) => {
  return tx.adminSession.create({
    data,
  });
};

export const findAdminSessionByTokenHash = async (
  refreshTokenHash,
  tx = prisma,
) => {
  return tx.adminSession.findUnique({
    where: {
      refreshTokenHash,
    },
    include: {
      adminUser: true,
    },
  });
};

export const findAdminSessionById = async (id, tx = prisma) => {
  return tx.adminSession.findUnique({
    where: { id },
    include: {
      adminUser: true,
    },
  });
};

export const rotateAdminSessionRefreshToken = async ({
  sessionId,
  currentTokenHash,
  nextTokenHash,
  now = new Date(),
}) => {
  return prisma.$transaction(async (tx) => {
    const result = await tx.adminSession.updateMany({
      where: {
        id: sessionId,
        refreshTokenHash: currentTokenHash,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        refreshTokenHash: nextTokenHash,
      },
    });

    if (result.count !== 1) return false;

    await tx.adminSessionRefreshToken.create({
      data: { sessionId, tokenHash: currentTokenHash },
    });
    return true;
  });
};

export const findConsumedRefreshTokenByHash = async (tokenHash, tx = prisma) => {
  return tx.adminSessionRefreshToken.findUnique({
    where: { tokenHash },
    select: { sessionId: true },
  });
};

export const revokeAdminSession = async (id, tx = prisma) => {
  return tx.adminSession.updateMany({
    where: { id, revokedAt: null },
    data: {
      revokedAt: new Date(),
    },
  });
};

export const revokeAllAdminSessions = async (adminUserId, tx = prisma) => {
  return tx.adminSession.updateMany({
    where: {
      adminUserId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
};
