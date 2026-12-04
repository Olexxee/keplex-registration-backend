import test, { afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import multer from "multer";
import { errorMiddleware } from "./errorMiddleware.js";
import {
  ForbiddenError,
  ValidationError,
} from "../classes/errorClasses.js";

afterEach(() => {
  mock.restoreAll();
});

const invokeMiddleware = (error, { headersSent = false } = {}) => {
  const response = {
    headersSent,
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  let forwardedError;
  const next = (nextError) => {
    forwardedError = nextError;
  };

  mock.method(console, "error", () => {});
  const result = errorMiddleware(
    error,
    { method: "POST", originalUrl: "/api/test" },
    response,
    next,
  );

  return { response, forwardedError, result };
};

test("returns safe operational errors and structured validation details", () => {
  const error = new ValidationError("Input is invalid.", [
    { path: ["email"], message: "Invalid email." },
  ]);
  const { response } = invokeMiddleware(error);

  assert.equal(response.statusCode, 422);
  assert.deepEqual(response.body, {
    success: false,
    message: "Input is invalid.",
    details: [{ path: ["email"], message: "Invalid email." }],
  });
});

test("maps forbidden application errors to 403 without exposing request origin", () => {
  const { response } = invokeMiddleware(
    new ForbiddenError("Origin is not allowed."),
  );

  assert.equal(response.statusCode, 403);
  assert.equal(response.body.message, "Origin is not allowed.");
});

test("does not expose unexpected error messages or stack traces", () => {
  const error = new Error("database password=do-not-leak");
  const { response } = invokeMiddleware(error);

  assert.equal(response.statusCode, 500);
  assert.equal(
    response.body.message,
    "An unexpected error occurred. Please try again later.",
  );
  assert.equal(JSON.stringify(response.body).includes("do-not-leak"), false);
  assert.equal("stack" in response.body, false);
});

test("maps Prisma unique constraint errors without exposing database fields", () => {
  const error = new Prisma.PrismaClientKnownRequestError("Unique constraint", {
    code: "P2002",
    clientVersion: "6.19.3",
    meta: { target: ["email"] },
  });
  const { response } = invokeMiddleware(error);

  assert.equal(response.statusCode, 409);
  assert.equal(
    response.body.message,
    "A record with these details already exists.",
  );
  assert.equal(response.body.message.includes("email"), false);
});

test("maps missing Prisma records to 404", () => {
  const error = new Prisma.PrismaClientKnownRequestError("Record missing", {
    code: "P2025",
    clientVersion: "6.19.3",
  });
  const { response } = invokeMiddleware(error);

  assert.equal(response.statusCode, 404);
  assert.equal(response.body.message, "The requested record could not be found.");
});

test("maps upload size errors to 413", () => {
  const { response } = invokeMiddleware(
    new multer.MulterError("LIMIT_FILE_SIZE"),
  );

  assert.equal(response.statusCode, 413);
});

test("maps malformed JSON errors to 400", () => {
  const { response } = invokeMiddleware(
    Object.assign(new Error("Unexpected token"), {
      type: "entity.parse.failed",
    }),
  );

  assert.equal(response.statusCode, 400);
  assert.equal(response.body.message, "The request contains invalid JSON.");
});

test("maps oversized request bodies to 413", () => {
  const { response } = invokeMiddleware(
    Object.assign(new Error("Request too large"), {
      type: "entity.too.large",
    }),
  );

  assert.equal(response.statusCode, 413);
});

test("delegates errors after response headers have been sent", () => {
  const error = new Error("stream failed");
  const { response, forwardedError, result } = invokeMiddleware(error, {
    headersSent: true,
  });

  assert.equal(forwardedError, error);
  assert.equal(result, undefined);
  assert.equal(response.statusCode, null);
  assert.equal(response.body, null);
});
test("logs request correlation without query strings, exception messages, or stacks", () => {
  const error = new Error("database password=do-not-leak");
  const logged = [];
  mock.method(console, "error", (entry) => logged.push(entry));
  const response = {
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  errorMiddleware(
    error,
    {
      method: "GET",
      path: "/api/private",
      originalUrl: "/api/private?token=query-secret",
      requestId: "server-request-id",
    },
    response,
    () => {},
  );

  assert.equal(logged.length, 1);
  const record = JSON.parse(logged[0]);
  assert.equal(record.requestId, "server-request-id");
  assert.equal(record.path, "/api/private");
  assert.equal(record.statusCode, 500);
  assert.equal(logged[0].includes("query-secret"), false);
  assert.equal(logged[0].includes("do-not-leak"), false);
  assert.equal(logged[0].includes("stack"), false);
});
