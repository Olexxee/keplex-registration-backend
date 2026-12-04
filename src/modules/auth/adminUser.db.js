import { prisma } from "../../config/prisma.js";

export const createAdminUser = async (data, tx = prisma) =>
  tx.adminUser.create({ data });

export const findAdminUserById = async (id, tx = prisma) =>
  tx.adminUser.findUnique({ where: { id } });

export const findAdminUserByEmail = async (email, tx = prisma) =>
  tx.adminUser.findUnique({ where: { email: email.toLowerCase() } });

export const updateAdminUser = async (id, data, tx = prisma) =>
  tx.adminUser.update({ where: { id }, data });

export const createAdminSession = async (data, tokenHash) =>
  prisma.$transaction(async (tx) => {
    const session = await tx.adminSession.create({ data });
    await tx.adminRefreshToken.create({
      data: { adminSessionId: session.id, tokenHash },
    });
    return session;
  });

export const findAdminRefreshTokenByHash = async (tokenHash, tx = prisma) =>
  tx.adminRefreshToken.findUnique({
    where: { tokenHash },
    include: {
      adminSession: {
        include: { adminUser: true },
      },
    },
  });

export const findAdminSessionById = async (id, tx = prisma) =>
  tx.adminSession.findUnique({
    where: { id },
    include: { adminUser: true },
  });

// A consumed token remains in the token-family table. Reuse revokes the entire
// session, including any newer refresh token already issued from this family.
export const rotateAdminSessionToken = async (
  { id, tokenId, currentTokenHash, nextTokenHash, now = new Date() },
) =>
  prisma.$transaction(async (tx) => {
    const consumed = await tx.adminRefreshToken.updateMany({
      where: { id: tokenId, adminSessionId: id, usedAt: null },
      data: { usedAt: now },
    });

    if (consumed.count !== 1) {
      await tx.adminSession.updateMany({
        where: { id, revokedAt: null },
        data: { revokedAt: now },
      });
      return { replayDetected: true, rotated: false };
    }

    const sessionUpdate = await tx.adminSession.updateMany({
      where: {
        id,
        refreshTokenHash: currentTokenHash,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { refreshTokenHash: nextTokenHash },
    });

    if (sessionUpdate.count !== 1) {
      await tx.adminSession.updateMany({
        where: { id, revokedAt: null },
        data: { revokedAt: now },
      });
      return { replayDetected: false, rotated: false };
    }

    await tx.adminRefreshToken.create({
      data: { adminSessionId: id, tokenHash: nextTokenHash },
    });

    return { replayDetected: false, rotated: true };
  });

export const revokeAdminSession = async (id, tx = prisma) =>
  tx.adminSession.updateMany({
    where: { id, revokedAt: null },
    data: { revokedAt: new Date() },
  });

export const revokeAllAdminSessions = async (adminUserId, tx = prisma) =>
  tx.adminSession.updateMany({
    where: { adminUserId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
