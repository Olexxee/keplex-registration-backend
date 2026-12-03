import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import * as registrationDb from "./registration.db.js";

after(async () => {
  await prisma.$disconnect();
});

test("concurrent checkouts cannot reserve more pending seats than programme capacity", async () => {
  const suffix = crypto.randomUUID();
  const program = await prisma.trainingProgram.create({
    data: {
      title: "Capacity Reservation Integration",
      slug: `capacity-reservation-${suffix}`,
      price: "100.00",
      currency: "NGN",
      capacity: 1,
      active: true,
    },
  });

  try {
    const reserveSeat = (email) => prisma.$transaction(async (tx) => {
      await registrationDb.lockTrainingProgramCapacity(program.id, tx);
      const reservedCount = await registrationDb.countCapacityReservingRegistrations(
        program.id,
        tx,
      );
      if (reservedCount >= 1) return false;

      await tx.registration.create({
        data: {
          name: "Capacity Test Student",
          email,
          trainingProgramId: program.id,
          status: "PENDING",
        },
      });
      return true;
    });

    const results = await Promise.all([
      reserveSeat(`first-${suffix}@example.invalid`),
      reserveSeat(`second-${suffix}@example.invalid`),
    ]);

    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(
      await prisma.registration.count({
        where: {
          trainingProgramId: program.id,
          status: { in: ["PENDING", "PAID"] },
        },
      }),
      1,
    );
  } finally {
    await prisma.registration.deleteMany({
      where: { trainingProgramId: program.id },
    });
    await prisma.trainingProgram.delete({ where: { id: program.id } });
  }
});
