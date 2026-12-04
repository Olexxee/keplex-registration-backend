import crypto from "crypto";
import jwt from "jsonwebtoken";

import { authConfig } from "../config/auth.js";

export const generateAccessToken = (admin, sessionId) => {
  if (!sessionId) {
    throw new TypeError("A session ID is required to issue an access token");
  }

  return jwt.sign(
    {
      sub: admin.id,
      sid: sessionId,
      role: admin.role,
      type: "access",
    },
    authConfig.accessTokenSecret,
    { expiresIn: authConfig.accessTokenExpiresIn },
  );
};

export const generateRefreshToken = () => crypto.randomBytes(64).toString("hex");

export const hashRefreshToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

export const verifyAccessToken = (token) =>
  jwt.verify(token, authConfig.accessTokenSecret);

export const getRefreshTokenExpiry = () =>
  new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
