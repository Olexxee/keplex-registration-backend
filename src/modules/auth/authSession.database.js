import assert from "node:assert/strict";
import test, { after } from "node:test";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../../config/prisma.js";
import * as authService from "./auth.service.js";
import { authMiddleware } from "../../middlewares/authMiddleware.js";
import { hashRefreshToken } from "../../config/authTokens.js";

after(async () => {
  await prisma.$disconnect();
});

const createAdmin = async () => {
  const suffix = crypto.randomUUID();
  const password = "Integration-test-password-42!";
  const admin = await prisma.adminUser.create({
    data: {
      name: "Auth Session Integration",
      email: `auth-session-${suffix}@example.invalid`,
      passwordHash: await bcrypt.hash(password, 4),
      role: "ADMIN",
      active: true,
    },
  });
  return { admin, password };
};

const authenticate = async (accessToken) => {
  let nextCalled = false;
  await authMiddleware(
    { headers: { authorization: `Bearer ${accessToken}` }, cookies: {} },
    {},
    () => { nextCalled = true; },
  );
  return nextCalled;
};

test("refresh rotates atomically and logout invalidates already-issued access tokens", async () => {
  const { admin, password } = await createAdmin();

  try {
    const loggedIn = await authService.login({ email: admin.email, password });
    const initialSession = await prisma.adminSession.findUnique({
      where: { refreshTokenHash: hashRefreshToken(loggedIn.refreshToken) },
    });
    assert.ok(initialSession);
    assert.equal(await authenticate(loggedIn.accessToken), true);

    const refreshed = await authService.refresh(loggedIn.refreshToken);
    assert.notEqual(refreshed.refreshToken, loggedIn.refreshToken);
    assert.equal(
      (await prisma.adminSession.findUnique({ where: { id: initialSession.id } })).refreshTokenHash,
      hashRefreshToken(refreshed.refreshToken),
    );
    await assert.rejects(authService.refresh(loggedIn.refreshToken), /reuse detected/);
    const revokedSession = await prisma.adminSession.findUnique({
      where: { id: initialSession.id },
    });
    assert.ok(revokedSession.revokedAt);
    await assert.rejects(authenticate(refreshed.accessToken));

    const secondLogin = await authService.login({ email: admin.email, password });
    await authService.logout(secondLogin.refreshToken);
    await assert.rejects(authenticate(secondLogin.accessToken));
  } finally {
    await prisma.adminSession.deleteMany({ where: { adminUserId: admin.id } });
    await prisma.adminUser.delete({ where: { id: admin.id } });
  }
});

test("concurrent refresh attempts consume the old token at most once", async () => {
  const { admin, password } = await createAdmin();

  try {
    const loggedIn = await authService.login({ email: admin.email, password });
    const results = await Promise.allSettled([
      authService.refresh(loggedIn.refreshToken),
      authService.refresh(loggedIn.refreshToken),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");

    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);

    const session = await prisma.adminSession.findFirst({
      where: { adminUserId: admin.id },
    });
    assert.ok(session);
    assert.ok(session.revokedAt, "a concurrent replay must revoke the session");
    assert.equal(
      session.refreshTokenHash,
      hashRefreshToken(fulfilled[0].value.refreshToken),
    );
  } finally {
    await prisma.adminSession.deleteMany({ where: { adminUserId: admin.id } });
    await prisma.adminUser.delete({ where: { id: admin.id } });
  }
});

test("protected requests use the current database role and reject inactive administrators", async () => {
  const { admin, password } = await createAdmin();

  try {
    const loggedIn = await authService.login({ email: admin.email, password });
    await prisma.adminUser.update({
      where: { id: admin.id },
      data: { role: "SUPER_ADMIN" },
    });

    const request = {
      headers: { authorization: `Bearer ${loggedIn.accessToken}` },
      cookies: {},
    };
    await authMiddleware(request, {}, () => {});
    assert.equal(request.user.role, "SUPER_ADMIN");

    await prisma.adminUser.update({
      where: { id: admin.id },
      data: { active: false },
    });
    await assert.rejects(authenticate(loggedIn.accessToken));
  } finally {
    await prisma.adminSession.deleteMany({ where: { adminUserId: admin.id } });
    await prisma.adminUser.delete({ where: { id: admin.id } });
  }
});
