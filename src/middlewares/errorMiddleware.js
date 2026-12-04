import { Prisma } from "@prisma/client";
import multer from "multer";

const getOperationalError = (err) => {
  if (
    err?.isOperational === true &&
    Number.isInteger(err.statusCode) &&
    err.statusCode >= 400 &&
    err.statusCode <= 599
  ) {
    return {
      statusCode: err.statusCode,
      message: err.message,
      details: Array.isArray(err.details) ? err.details : undefined,
    };
  }

  return null;
};

const handlePrismaError = (err) => {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) {
    return null;
  }

  switch (err.code) {
    case "P2002":
      return { statusCode: 409, message: "A record with these details already exists." };
    case "P2003":
      return {
        statusCode: 409,
        message: "This record cannot be changed because it is linked to other records.",
      };
    case "P2025":
      return { statusCode: 404, message: "The requested record could not be found." };
    default:
      return null;
  }
};

const handleUploadError = (err) => {
  if (!(err instanceof multer.MulterError)) return null;

  switch (err.code) {
    case "LIMIT_FILE_SIZE":
      return { statusCode: 413, message: "One or more uploaded files exceed the allowed size." };
    case "LIMIT_FILE_COUNT":
    case "LIMIT_UNEXPECTED_FILE":
    case "LIMIT_FIELD_COUNT":
    case "LIMIT_PART_COUNT":
      return {
        statusCode: 400,
        message: "The uploaded files do not match the expected upload requirements.",
      };
    default:
      return { statusCode: 400, message: "The uploaded files could not be processed." };
  }
};

const handleBodyParserError = (err) => {
  if (err?.type === "entity.parse.failed") {
    return { statusCode: 400, message: "The request contains invalid JSON." };
  }
  if (err?.type === "entity.too.large") {
    return { statusCode: 413, message: "The request body is too large." };
  }
  return null;
};

const logApiError = ({ err, req, statusCode }) => {
  // Exception messages, stacks, query strings and request bodies are
  // deliberately excluded: they can contain credentials or personal data.
  console.error(JSON.stringify({
    level: "error",
    event: "http.request_error",
    requestId: req.requestId ?? null,
    method: req.method,
    path: req.path,
    statusCode,
    errorName: typeof err?.name === "string" ? err.name : "UnknownError",
    errorCode: typeof err?.code === "string" ? err.code : null,
  }));
};

export const errorMiddleware = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  const mappedError =
    getOperationalError(err) ||
    handlePrismaError(err) ||
    handleUploadError(err) ||
    handleBodyParserError(err);

  const statusCode = mappedError?.statusCode ?? 500;
  const message =
    mappedError?.message ??
    "An unexpected error occurred. Please try again later.";

  logApiError({ err, req, statusCode });

  return res.status(statusCode).json({
    success: false,
    message,
    ...(mappedError?.details?.length ? { details: mappedError.details } : {}),
  });
};
