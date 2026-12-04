import bcrypt from "bcryptjs";
import * as adminDb from "./adminUser.db.js";
import {
  BadRequestError,
  UnauthorizedError,
} from "../../classes/errorClasses.js";
import {
  generateAccessToken,
  generateRefreshToken,
  getRefreshTokenExpiry,
  hashRefreshToken,
} from "../../config/authTokens.js";

const sanitizeAdmin = (admin) => ({
  id: admin.id,
  name: admin.name,
  email: admin.email,
  role: admin.role,
  active: admin.active,
});

export const createAdmin = async ({ name, email, password, role = "ADMIN" }) => {
  const normalizedEmail = email.trim().toLowerCase();
  const existingAdmin = await adminDb.findAdminUserByEmail(normalizedEmail);

  if (existingAdmin) {
    throw new BadRequestError("An admin with this email already exists");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await adminDb.createAdminUser({
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
    role,
  });

  return sanitizeAdmin(admin);
};

export const login = async ({ email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();
  const admin = await adminDb.findAdminUserByEmail(normalizedEmail);

  if (!admin) throw new UnauthorizedError("Invalid email or password");
  if (!admin.active) throw new UnauthorizedError("Admin account is disabled");

  const passwordMatches = await bcrypt.compare(password, admin.passwordHash);
  if (!passwordMatches) throw new UnauthorizedError("Invalid email or password");

  const refreshToken = generateRefreshToken();
  const session = await adminDb.createAdminSession(
    {
      adminUserId: admin.id,
      refreshTokenHash: hashRefreshToken(refreshToken),
      expiresAt: getRefreshTokenExpiry(),
    },
    hashRefreshToken(refreshToken),
  );

  return {
    admin: sanitizeAdmin(admin),
    accessToken: generateAccessToken(admin, session.id),
    refreshToken,
  };
};

export const refresh = async (refreshToken) => {
  if (!refreshToken) {
    throw new UnauthorizedError("Refresh token is required");
  }

  const currentTokenHash = hashRefreshToken(refreshToken);
  const tokenRecord = await adminDb.findAdminRefreshTokenByHash(currentTokenHash);

  if (!tokenRecord) throw new UnauthorizedError("Invalid refresh token");

  const session = tokenRecord.adminSession;
  const now = new Date();

  // Reuse of any consumed token in this session's history revokes the complete
  // token family. This is checked before the session-revoked guard so replay
  // attempts remain observable after a newer token has been issued.
  if (tokenRecord.usedAt) {
    await adminDb.rotateAdminSessionToken({
      id: session.id,
      tokenId: tokenRecord.id,
      currentTokenHash,
      nextTokenHash: currentTokenHash,
      now,
    });
    throw new UnauthorizedError("Refresh token reuse detected; session revoked");
  }

  if (session.revokedAt) {
    throw new UnauthorizedError("Refresh session has been revoked");
  }
  if (session.expiresAt <= now) {
    throw new UnauthorizedError("Refresh session has expired");
  }
  if (!session.adminUser.active) {
    await adminDb.revokeAdminSession(session.id);
    throw new UnauthorizedError("Admin account is disabled");
  }

  const nextRefreshToken = generateRefreshToken();
  const nextTokenHash = hashRefreshToken(nextRefreshToken);
  const rotation = await adminDb.rotateAdminSessionToken({
    id: session.id,
    tokenId: tokenRecord.id,
    currentTokenHash,
    nextTokenHash,
    now,
  });

  if (rotation.replayDetected) {
    throw new UnauthorizedError("Refresh token reuse detected; session revoked");
  }
  if (!rotation.rotated) {
    throw new UnauthorizedError("Refresh session is no longer active");
  }

  return {
    admin: sanitizeAdmin(session.adminUser),
    accessToken: generateAccessToken(session.adminUser, session.id),
    refreshToken: nextRefreshToken,
  };
};

export const logout = async (refreshToken) => {
  if (!refreshToken) return;

  const tokenRecord = await adminDb.findAdminRefreshTokenByHash(
    hashRefreshToken(refreshToken),
  );

  if (tokenRecord && !tokenRecord.adminSession.revokedAt) {
    await adminDb.revokeAdminSession(tokenRecord.adminSessionId);
  }
};

export const getCurrentAdmin = async (adminId) => {
  const admin = await adminDb.findAdminUserById(adminId);
  if (!admin || !admin.active) {
    throw new UnauthorizedError("Admin account is unavailable");
  }
  return sanitizeAdmin(admin);
};
