import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import * as registrationDb from "./registration.db.js";

after(async () => {
  await prisma.$disconnect();
});

test("closed registrations remain historical while only one active registration is allowed", async () => {
  const suffix = crypto.randomUUID();
  const program = await prisma.trainingProgram.create({
    data: {
      title: "Registration Re-entry Integration",
      slug: `registration-reentry-${suffix}`,
      price: "100.00",
      currency: "NGN",
      active: true,
    },
  });
  const email = `reentry-${suffix}@example.invalid`;

  try {
    await prisma.registration.create({
      data: { name: "Previous Student", email, trainingProgramId: program.id, status: "CANCELLED" },
    });
    await prisma.registration.create({
      data: { name: "Returning Student", email, trainingProgramId: program.id, status: "PENDING" },
    });

    const activeRegistration = await registrationDb.findRegistrationByProgramAndEmail(
      program.id,
      email,
    );
    const registrationHistory = await registrationDb.findRegistrationHistoryByProgramAndEmail(
      program.id,
      email,
    );
    assert.equal(activeRegistration.status, "PENDING");
    assert.equal(registrationHistory.length, 2);

    await assert.rejects(
      prisma.registration.create({
        data: { name: "Duplicate Active", email, trainingProgramId: program.id, status: "PENDING" },
      }),
      (error) => error?.code === "P2002",
    );

    assert.equal(await prisma.registration.count({ where: { trainingProgramId: program.id, email } }), 2);
  } finally {
    await prisma.registration.deleteMany({ where: { trainingProgramId: program.id } });
    await prisma.trainingProgram.delete({ where: { id: program.id } });
  }
});

test("registration identity advisory lock serializes concurrent checkout attempts", async () => {
  const suffix = crypto.randomUUID();
  const program = await prisma.trainingProgram.create({
    data: {
      title: "Registration Identity Lock Integration",
      slug: `registration-identity-lock-${suffix}`,
      price: "100.00",
      currency: "NGN",
      active: true,
    },
  });
  const email = `identity-lock-${suffix}@example.invalid`;

  try {
    const prepare = () => prisma.$transaction(async (tx) => {
      await registrationDb.lockRegistrationIdentity(program.id, email, tx);
      let registration = await registrationDb.findRegistrationByProgramAndEmail(program.id, email, tx);
      if (!registration) {
        registration = await registrationDb.createRegistration({
          name: "Concurrent Student",
          email,
          trainingProgramId: program.id,
          status: "PENDING",
        }, tx);
      }
      return registration.id;
    });

    const ids = await Promise.all([prepare(), prepare()]);
    assert.equal(ids[0], ids[1]);
    assert.equal(await prisma.registration.count({ where: { trainingProgramId: program.id, email } }), 1);
  } finally {
    await prisma.registration.deleteMany({ where: { trainingProgramId: program.id } });
    await prisma.trainingProgram.delete({ where: { id: program.id } });
  }
});
