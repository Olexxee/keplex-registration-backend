import { UnauthorizedError } from "../classes/errorClasses.js";
import { verifyAccessToken } from "../config/authTokens.js";
import { findAdminSessionById } from "../modules/auth/adminUser.db.js";

const getAccessToken = (req) => {
  const authorization = req.headers.authorization;
  if (authorization?.startsWith("Bearer ")) {
    return authorization.slice(7).trim();
  }
  return req.cookies?.keplex_access_token;
};

export const authMiddleware = async (req, _res, next) => {
  const token = getAccessToken(req);
  if (!token) {
    throw new UnauthorizedError("Authentication required");
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new UnauthorizedError("Invalid or expired access token");
  }

  if (
    payload.type !== "access" ||
    !payload.sub ||
    !payload.sid ||
    !payload.role
  ) {
    throw new UnauthorizedError("Invalid access token");
  }

  const session = await findAdminSessionById(payload.sid);
  if (
    !session ||
    session.adminUserId !== payload.sub ||
    session.revokedAt ||
    session.expiresAt <= new Date() ||
    !session.adminUser?.active
  ) {
    throw new UnauthorizedError("Administrator session is no longer active");
  }

  // Resolve the current role from the database so role changes take effect
  // immediately instead of waiting for the access JWT to expire.
  req.user = {
    id: session.adminUser.id,
    role: session.adminUser.role,
  };

  return next();
};
