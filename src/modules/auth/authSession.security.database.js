import assert from "node:assert/strict";
import test, { after } from "node:test";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import * as authService from "./auth.service.js";
import { authMiddleware } from "../../middlewares/authMiddleware.js";
import { UnauthorizedError } from "../../classes/errorClasses.js";

after(async () => {
  await prisma.$disconnect();
});

test("refresh rotation is single-use and access tokens stop working after revocation", async () => {
  const suffix = crypto.randomUUID();
  let admin;
  let session;

  try {
    admin = await prisma.adminUser.create({
      data: {
        name: "Auth Session Integration",
        email: `auth-session-${suffix}@example.invalid`,
        passwordHash: "unused-in-this-test",
        role: "ADMIN",
        active: true,
      },
    });

    const initialRefreshToken = crypto.randomBytes(64).toString("hex");
    const { hashRefreshToken } = await import("../../config/authTokens.js");
    session = await prisma.adminSession.create({
      data: {
        adminUserId: admin.id,
        refreshTokenHash: hashRefreshToken(initialRefreshToken),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    const attempts = await Promise.allSettled([
      authService.refresh(initialRefreshToken),
      authService.refresh(initialRefreshToken),
    ]);
    const fulfilled = attempts.filter((attempt) => attempt.status === "fulfilled");
    const rejected = attempts.filter((attempt) => attempt.status === "rejected");

    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.ok(rejected[0].reason instanceof UnauthorizedError);

    const rotated = fulfilled[0].value;
    assert.ok(rotated.refreshToken);
    assert.notEqual(rotated.refreshToken, initialRefreshToken);
    assert.equal(rotated.admin.id, admin.id);

    await assert.rejects(
      authService.refresh(initialRefreshToken),
      UnauthorizedError,
    );

    const request = {
      headers: { authorization: `Bearer ${rotated.accessToken}` },
      cookies: {},
    };
    let nextCalls = 0;
    await authMiddleware(request, {}, () => { nextCalls += 1; });
    assert.equal(nextCalls, 1);
    assert.equal(request.user.sessionId, session.id);

    await prisma.adminSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    await assert.rejects(
      authMiddleware(
        { headers: { authorization: `Bearer ${rotated.accessToken}` }, cookies: {} },
        {},
        () => {},
      ),
      UnauthorizedError,
    );
  } finally {
    if (session) {
      await prisma.adminSession.deleteMany({ where: { id: session.id } });
    }
    if (admin) {
      await prisma.adminUser.deleteMany({ where: { id: admin.id } });
    }
  }
});
