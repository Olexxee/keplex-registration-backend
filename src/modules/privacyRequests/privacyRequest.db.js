import { prisma } from "../../config/prisma.js";

const adminRequestInclude = {
  assignedAdmin: { select: { id: true, name: true, email: true, role: true } },
  registration: {
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      trainingProgram: { select: { id: true, title: true } },
    },
  },
};

export const createPrivacyRequest = (data, tx = prisma) =>
  tx.privacyRequest.create({ data });

export const listPrivacyRequests = ({ where, skip, take }, tx = prisma) =>
  tx.privacyRequest.findMany({
    where,
    skip,
    take,
    orderBy: [{ receivedAt: "desc" }],
    include: adminRequestInclude,
  });

export const countPrivacyRequests = (where, tx = prisma) =>
  tx.privacyRequest.count({ where });

export const findPrivacyRequestById = (id, tx = prisma) =>
  tx.privacyRequest.findUnique({ where: { id }, include: adminRequestInclude });

export const updatePrivacyRequest = (id, data, tx = prisma) =>
  tx.privacyRequest.update({ where: { id }, data, include: adminRequestInclude });

export const createAdminAuditEvent = (data, tx = prisma) =>
  tx.adminAuditEvent.create({ data });
