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

export const createAdmin = async ({
  name,
  email,
  password,
  role = "ADMIN",
}) => {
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

  if (!admin) {
    throw new UnauthorizedError("Invalid email or password");
  }

  if (!admin.active) {
    throw new UnauthorizedError("Admin account is disabled");
  }

  const passwordMatches = await bcrypt.compare(password, admin.passwordHash);

  if (!passwordMatches) {
    throw new UnauthorizedError("Invalid email or password");
  }

  const refreshToken = generateRefreshToken();
  const session = await adminDb.createAdminSession({
    adminUserId: admin.id,
    refreshTokenHash: hashRefreshToken(refreshToken),
    expiresAt: getRefreshTokenExpiry(),
  });
  const accessToken = generateAccessToken(admin, session.id);

  return {
    admin: sanitizeAdmin(admin),
    accessToken,
    refreshToken,
  };
};

export const refresh = async (refreshToken) => {
  if (!refreshToken) {
    throw new UnauthorizedError("Refresh token is required");
  }

  const currentTokenHash = hashRefreshToken(refreshToken);
  const session = await adminDb.findAdminSessionByTokenHash(currentTokenHash);

  if (!session) {
    const consumedToken = await adminDb.findConsumedRefreshTokenByHash(currentTokenHash);
    if (consumedToken) {
      await adminDb.revokeAdminSession(consumedToken.sessionId);
      throw new UnauthorizedError("Refresh token reuse detected; session revoked");
    }
    throw new UnauthorizedError("Invalid refresh token");
  }

  const now = new Date();
  if (session.revokedAt) {
    throw new UnauthorizedError("Refresh session has been revoked");
  }

  if (session.expiresAt <= now) {
    throw new UnauthorizedError("Refresh session has expired");
  }

  if (!session.adminUser.active) {
    throw new UnauthorizedError("Admin account is disabled");
  }

  const nextRefreshToken = generateRefreshToken();
  const rotated = await adminDb.rotateAdminSessionRefreshToken({
    sessionId: session.id,
    currentTokenHash,
    nextTokenHash: hashRefreshToken(nextRefreshToken),
    now,
  });

  // The conditional update is the concurrency guard: only one request can
  // consume a refresh token. Concurrent/replayed requests cannot mint tokens.
  if (!rotated) {
    const consumedToken = await adminDb.findConsumedRefreshTokenByHash(currentTokenHash);
    if (consumedToken) {
      await adminDb.revokeAdminSession(consumedToken.sessionId);
      throw new UnauthorizedError("Refresh token reuse detected; session revoked");
    }
    throw new UnauthorizedError("Refresh session is no longer active");
  }

  return {
    admin: sanitizeAdmin(session.adminUser),
    accessToken: generateAccessToken(session.adminUser, session.id),
    refreshToken: nextRefreshToken,
  };
};

export const logout = async (refreshToken) => {
  if (!refreshToken) {
    return;
  }

  const tokenHash = hashRefreshToken(refreshToken);
  const session = await adminDb.findAdminSessionByTokenHash(tokenHash);

  if (session && !session.revokedAt) {
    await adminDb.revokeAdminSession(session.id);
  }
};

export const getCurrentAdmin = async (adminId) => {
  const admin = await adminDb.findAdminUserById(adminId);

  if (!admin || !admin.active) {
    throw new UnauthorizedError("Admin account is unavailable");
  }

  return sanitizeAdmin(admin);
};
