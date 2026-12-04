import assert from "node:assert/strict";
import test, { after } from "node:test";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import * as authService from "./auth.service.js";
import { authMiddleware } from "../../middlewares/authMiddleware.js";
import { UnauthorizedError } from "../../classes/errorClasses.js";
import { hashRefreshToken } from "../../config/authTokens.js";

after(async () => {
  await prisma.$disconnect();
});

test("refresh rotation rejects replay and revokes the complete session family", async () => {
  const suffix = crypto.randomUUID();
  let admin;
  const sessionIds = [];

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
    const session = await prisma.adminSession.create({
      data: {
        adminUserId: admin.id,
        refreshTokenHash: hashRefreshToken(initialRefreshToken),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    sessionIds.push(session.id);
    await prisma.adminRefreshToken.create({
      data: {
        adminSessionId: session.id,
        tokenHash: hashRefreshToken(initialRefreshToken),
      },
    });

    const rotated = await authService.refresh(initialRefreshToken);
    assert.ok(rotated.refreshToken);
    assert.notEqual(rotated.refreshToken, initialRefreshToken);
    assert.equal(rotated.admin.id, admin.id);

    const request = {
      headers: { authorization: `Bearer ${rotated.accessToken}` },
      cookies: {},
    };
    let nextCalls = 0;
    await authMiddleware(request, {}, () => { nextCalls += 1; });
    assert.equal(nextCalls, 1);
    assert.equal(request.user.sessionId, session.id);

    await assert.rejects(
      authService.refresh(initialRefreshToken),
      UnauthorizedError,
    );

    const revokedSession = await prisma.adminSession.findUnique({
      where: { id: session.id },
    });
    assert.ok(revokedSession.revokedAt);

    await assert.rejects(
      authService.refresh(rotated.refreshToken),
      UnauthorizedError,
    );
    await assert.rejects(
      authMiddleware(
        { headers: { authorization: `Bearer ${rotated.accessToken}` }, cookies: {} },
        {},
        () => {},
      ),
      UnauthorizedError,
    );
  } finally {
    if (sessionIds.length) {
      await prisma.adminSession.deleteMany({ where: { id: { in: sessionIds } } });
    }
    if (admin) {
      await prisma.adminUser.deleteMany({ where: { id: admin.id } });
    }
  }
});

test("concurrent refresh attempts cannot both rotate the same token", async () => {
  const suffix = crypto.randomUUID();
  let admin;
  let session;

  try {
    admin = await prisma.adminUser.create({
      data: {
        name: "Concurrent Auth Integration",
        email: `auth-concurrent-${suffix}@example.invalid`,
        passwordHash: "unused-in-this-test",
        role: "ADMIN",
        active: true,
      },
    });

    const token = crypto.randomBytes(64).toString("hex");
    session = await prisma.adminSession.create({
      data: {
        adminUserId: admin.id,
        refreshTokenHash: hashRefreshToken(token),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    await prisma.adminRefreshToken.create({
      data: { adminSessionId: session.id, tokenHash: hashRefreshToken(token) },
    });

    const results = await Promise.allSettled([
      authService.refresh(token),
      authService.refresh(token),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(results.filter((result) => result.status === "rejected").length, 1);

    const persistedSession = await prisma.adminSession.findUnique({
      where: { id: session.id },
    });
    assert.ok(persistedSession.revokedAt);
  } finally {
    if (session) {
      await prisma.adminSession.deleteMany({ where: { id: session.id } });
    }
    if (admin) {
      await prisma.adminUser.deleteMany({ where: { id: admin.id } });
    }
  }
});
