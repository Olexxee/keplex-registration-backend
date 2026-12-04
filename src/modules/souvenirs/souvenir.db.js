import { prisma } from "../../config/prisma.js";


const publicInclude = {
  media: {
    orderBy: [
      { isPrimary: "desc" },
      { sortOrder: "asc" },
    ],
  },
  colorOptions: {
    where: { active: true },
    orderBy: [
      { displayOrder: "asc" },
      { name: "asc" },
    ],
    select: {
      id: true,
      name: true,
      colorHex: true,
      swatchImageUrl: true,
      displayOrder: true,
    },
  },
  priceTiers: {
    where: { isCurrent: true, unitPrice: { not: null } },
    orderBy: [
      { minQuantity: "asc" },
      { displayOrder: "asc" },
    ],
    select: {
      id: true,
      label: true,
      minQuantity: true,
      maxQuantity: true,
      unitPrice: true,
      currency: true,
      displayOrder: true,
    },
  },
};

const adminInclude = {
  media: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
  colorOptions: { orderBy: [{ displayOrder: "asc" }, { name: "asc" }] },
  priceTiers: { orderBy: [{ minQuantity: "asc" }, { displayOrder: "asc" }] },
};

export const listPublicProducts = (tx = prisma) =>
  tx.souvenirProduct.findMany({
    where: { active: true, archivedAt: null, priceTiers: { some: { isCurrent: true, unitPrice: { not: null } } } },
    orderBy: [
      { featured: "desc" },
      { displayOrder: "asc" },
      { createdAt: "desc" },
    ],
    include: publicInclude,
  });
export const findPublicProductBySlug = (slug, tx = prisma) =>
  tx.souvenirProduct.findFirst({
    where: { slug, active: true, archivedAt: null, priceTiers: { some: { isCurrent: true, unitPrice: { not: null } } } },
    include: publicInclude,
  });
export const listAdminProducts = (tx = prisma) =>
  tx.souvenirProduct.findMany({
    orderBy: [{ displayOrder: "asc" }, { createdAt: "desc" }],
    include: adminInclude,
  });
export const findProductById = (id, tx = prisma) =>
  tx.souvenirProduct.findUnique({
    where: { id },
    include: adminInclude,
  });
export const findProductIdById = (id, tx = prisma) =>
  tx.souvenirProduct.findUnique({
    where: { id },
    select: { id: true },
  });
export const findPrimaryProductMedia = (productId, tx = prisma) =>
  tx.souvenirProductMedia.findFirst({
    where: { productId, isPrimary: true },
    select: { id: true },
  });

export const findProductBySlug = (slug, tx = prisma) =>
  tx.souvenirProduct.findUnique({
    where: { slug },
    select: { id: true, slug: true },
  });
export const createProduct = (data, tx = prisma) =>
  tx.souvenirProduct.create({
    data,
    include: adminInclude,
  });
export const updateProduct = (id, data, tx = prisma) =>
  tx.souvenirProduct.update({
    where: { id },
    data,
    include: adminInclude,
  });
export const countOrdersForProduct = (productId, tx = prisma) =>
  tx.souvenirOrder.count({ where: { productId } });
export const deleteProduct = (id, tx = prisma) =>
  tx.souvenirProduct.delete({ where: { id } });
export const createColorOption = (data, tx = prisma) =>
  tx.souvenirColorOption.create({ data });
export const findColorOptionById = (id, tx = prisma) =>
  tx.souvenirColorOption.findUnique({
    where: { id },
    include: { product: true },
  });
export const updateColorOption = (id, data, tx = prisma) =>
  tx.souvenirColorOption.update({ where: { id }, data });
export const createPriceTier = (data, tx = prisma) =>
  tx.souvenirPriceTier.create({ data });
export const findPriceTierById = (id, tx = prisma) =>
  tx.souvenirPriceTier.findUnique({
    where: { id },
    include: { product: true },
  });
export const listPriceTiersForProduct = (productId, tx = prisma) =>
  tx.souvenirPriceTier.findMany({
    where: { productId },
    orderBy: [{ minQuantity: "asc" }, { displayOrder: "asc" }],
  });
export const updatePriceTier = (id, data, tx = prisma) =>
  tx.souvenirPriceTier.update({ where: { id }, data });
export const deletePriceTier = (id, tx = prisma) =>
  tx.souvenirPriceTier.delete({ where: { id } });
export const countOrdersForPriceTier = (priceTierId, tx = prisma) =>
  tx.souvenirOrder.count({ where: { priceTierId } });
export const createProductMedia = (data, tx = prisma) =>
  tx.souvenirProductMedia.create({ data });
export const findProductMediaById = (id, tx = prisma) =>
  tx.souvenirProductMedia.findUnique({ where: { id } });
export const findNextProductMedia = (productId, excludedId, tx = prisma) =>
  tx.souvenirProductMedia.findFirst({
    where: { productId, id: { not: excludedId } },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
export const deleteProductMedia = (id, tx = prisma) =>
  tx.souvenirProductMedia.delete({ where: { id } });
export const updateProductMedia = (id, data, tx = prisma) =>
  tx.souvenirProductMedia.update({ where: { id }, data });
export const clearPrimaryProductMedia = (productId, tx = prisma) =>
  tx.souvenirProductMedia.updateMany({
    where: { productId, isPrimary: true },
    data: { isPrimary: false },
  });
export const getActivePriceTierCount = (productId, tx = prisma) =>
  tx.souvenirPriceTier.count({
    where: { productId, active: true, unitPrice: { not: null } },
  });
export const listCurrentPriceTiers = (productId, version, tx = prisma) =>
  tx.souvenirPriceTier.findMany({
    where: { productId, version, isCurrent: true },
    orderBy: { minQuantity: "asc" },
  });
export const countCurrentPriceTiers = (productId, version, tx = prisma) =>
  tx.souvenirPriceTier.count({
    where: { productId, version, isCurrent: true, unitPrice: { not: null } },
  });
export const getCurrentPricingSchedule = async (productId, tx = prisma) => {
  const product = await tx.souvenirProduct.findUnique({
    where: { id: productId },
    select: { id: true, name: true, active: true, archivedAt: true, pricingVersion: true },
  });
  if (!product) return null;
  const bands = await listCurrentPriceTiers(productId, product.pricingVersion, tx);
  return { product, bands };
};
export const archiveCurrentPriceBands = (productId, tx = prisma) =>
  tx.souvenirPriceTier.updateMany({
    where: { productId, isCurrent: true },
    data: { isCurrent: false },
  });
export const createCurrentPriceBands = (productId, version, bands, tx = prisma) =>
  tx.souvenirPriceTier.createMany({
    data: bands.map((band) => ({
      ...band,
      productId,
      version,
      isCurrent: true,
      active: true,
      totalPrice: band.unitPrice,
    })),
  });
export const updateProductPricingVersion = (productId, pricingVersion, tx = prisma) =>
  tx.souvenirProduct.update({
    where: { id: productId },
    data: { pricingVersion },
  });

export const findActiveColorOptionsByIds = (productId, ids, tx = prisma) =>
  tx.souvenirColorOption.findMany({
    where: { productId, id: { in: ids }, active: true },
    select: { id: true, name: true, colorHex: true },
  });

const orderInclude = {
  colorSelections: { orderBy: { createdAt: "asc" } },
};

const quoteInclude = {
  items: { orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }] },
  media: { orderBy: { createdAt: "asc" } },
};

const enquiryInclude = {
  media: { orderBy: { createdAt: "asc" } },
  product: { select: { id: true, name: true, slug: true } },
  quotes: { orderBy: { version: "desc" }, include: quoteInclude },
};

export const findActiveProductForOrder = (id, tx = prisma) =>
  tx.souvenirProduct.findFirst({
    where: { id, active: true, archivedAt: null },
    include: {
      colorOptions: { where: { active: true } },
      priceTiers: { where: { isCurrent: true, unitPrice: { not: null } }, orderBy: { minQuantity: "asc" } },
    },
  });

export const createSouvenirOrder = (data, tx = prisma) =>
  tx.souvenirOrder.create({ data, include: orderInclude });

export const createSouvenirOrderColors = (orderId, colors, tx = prisma) =>
  tx.souvenirOrderColor.createMany({
    data: colors.map((color) => ({ ...color, orderId })),
  });

export const findOrderByTokenHash = (accessTokenHash, tx = prisma) =>
  tx.souvenirOrder.findUnique({
    where: { accessTokenHash },
    include: {
      ...orderInclude,
      product: { select: { name: true, slug: true } },
    },
  });

export const listSouvenirOrders = (
  { status, page = 1, limit = 20 } = {},
  tx = prisma,
) =>
  tx.souvenirOrder.findMany({
    where: status ? { status } : {},
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * limit,
    take: limit,
    include: {
      ...orderInclude,
      product: { select: { id: true, name: true, slug: true } },
      payments: { orderBy: { createdAt: "desc" }, select: { id: true, reference: true, amount: true, currency: true, status: true, paidAt: true, createdAt: true } },
    },
  });

export const countSouvenirOrders = (where = {}, tx = prisma) =>
  tx.souvenirOrder.count({ where });

export const findSouvenirOrderById = (id, tx = prisma) =>
  tx.souvenirOrder.findUnique({
    where: { id },
    include: {
      ...orderInclude,
      product: { select: { id: true, name: true, slug: true } },
    },
  });

export const updateSouvenirOrder = (id, data, tx = prisma) =>
  tx.souvenirOrder.update({
    where: { id },
    data,
    include: {
      ...orderInclude,
      product: { select: { id: true, name: true, slug: true } },
    },
  });

export const createSouvenirEnquiry = (data, tx = prisma) =>
  tx.souvenirEnquiry.create({ data, include: enquiryInclude });

export const createSouvenirEnquiryMedia = (data, tx = prisma) =>
  tx.souvenirEnquiryMedia.createMany({ data });

export const findEnquiryByTokenHash = (accessTokenHash, tx = prisma) =>
  tx.souvenirEnquiry.findUnique({
    where: { accessTokenHash },
    include: enquiryInclude,
  });

export const findEnquiryForGuestAccessRequest = (publicReference, tx = prisma) =>
  tx.souvenirEnquiry.findUnique({
    where: { publicReference },
    select: { id: true, publicReference: true, customerName: true, customerEmail: true },
  });

export const createSouvenirGuestAccessChallenge = async ({ enquiryId, challengeTokenHash, codeHash, expiresAt, emailPayload }) =>
  prisma.$transaction(async (tx) => {
    await tx.souvenirGuestAccessChallenge.updateMany({
      where: { enquiryId, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    const challenge = await tx.souvenirGuestAccessChallenge.create({
      data: { enquiryId, challengeTokenHash, codeHash, expiresAt },
    });
    await tx.emailOutbox.create({
      data: {
        type: "SOUVENIR_NOTIFICATION",
        dedupeKey: `souvenir-access-code:${challenge.id}`,
        payload: emailPayload,
      },
    });
    return challenge;
  });

export const findSouvenirGuestAccessChallenge = (publicReference, challengeTokenHash, tx = prisma) =>
  tx.souvenirGuestAccessChallenge.findFirst({
    where: { challengeTokenHash, consumedAt: null, enquiry: { publicReference } },
    select: { id: true, enquiryId: true, codeHash: true, expiresAt: true, attempts: true },
  });

export const incrementSouvenirGuestAccessChallengeAttempts = (id, tx = prisma) =>
  tx.souvenirGuestAccessChallenge.updateMany({
    where: { id, consumedAt: null, attempts: { lt: 5 }, expiresAt: { gt: new Date() } },
    data: { attempts: { increment: 1 } },
  });

export const consumeSouvenirGuestAccessChallengeAndCreateSession = async ({ challengeId, enquiryId, tokenHash, expiresAt }) =>
  prisma.$transaction(async (tx) => {
    const consumed = await tx.souvenirGuestAccessChallenge.updateMany({
      where: { id: challengeId, consumedAt: null, attempts: { lt: 5 }, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1) return false;
    await tx.souvenirGuestAccessSession.create({ data: { enquiryId, tokenHash, expiresAt } });
    return true;
  });

export const findSouvenirEnquiryByCredentials = (publicReference, accessTokenHash, tx = prisma) =>
  tx.souvenirEnquiry.findFirst({
    where: { publicReference, OR: [
      { accessTokenHash },
      { guestAccessSessions: { some: { tokenHash: accessTokenHash, expiresAt: { gt: new Date() }, revokedAt: null } } },
    ] },
    include: enquiryInclude,
  });

export const listSouvenirEnquiries = (
  { status, page = 1, limit = 20 } = {},
  tx = prisma,
) =>
  tx.souvenirEnquiry.findMany({
    where: status ? { status } : {},
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * limit,
    take: limit,
    include: enquiryInclude,
  });

export const countSouvenirEnquiries = (where = {}, tx = prisma) =>
  tx.souvenirEnquiry.count({ where });

export const findSouvenirEnquiryById = (id, tx = prisma) =>
  tx.souvenirEnquiry.findUnique({
    where: { id },
    include: enquiryInclude,
  });

export const updateSouvenirEnquiry = (id, data, tx = prisma) =>
  tx.souvenirEnquiry.update({
    where: { id },
    data,
    include: enquiryInclude,
  });

export const getNextSouvenirQuoteVersion = async (enquiryId, tx = prisma) => {
  const latest = await tx.souvenirQuote.findFirst({
    where: { enquiryId },
    orderBy: { version: "desc" },
    select: { version: true },
  });
  return (latest?.version ?? 0) + 1;
};

export const createSouvenirQuote = (data, tx = prisma) =>
  tx.souvenirQuote.create({
    data: {
      ...data,
      items: { create: data.items },
    },
    include: quoteInclude,
  });

export const findSouvenirQuoteById = (id, tx = prisma) =>
  tx.souvenirQuote.findUnique({ where: { id }, include: quoteInclude });

export const findSouvenirQuoteByIdAndEnquiry = (id, enquiryId, tx = prisma) =>
  tx.souvenirQuote.findFirst({
    where: { id, enquiryId },
    include: quoteInclude,
  });

export const updateSouvenirQuote = (id, data, tx = prisma) =>
  tx.souvenirQuote.update({ where: { id }, data, include: quoteInclude });

export const updateSouvenirQuotes = (where, data, tx = prisma) =>
  tx.souvenirQuote.updateMany({ where, data });

export const createSouvenirQuoteMedia = (data, tx = prisma) =>
  tx.souvenirQuoteMedia.createMany({ data });

export const updateSouvenirEnquiryStatus = (id, status, tx = prisma) =>
  tx.souvenirEnquiry.update({
    where: { id },
    data: { status },
    include: enquiryInclude,
  });
