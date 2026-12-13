import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

const correlationIdPattern = /^[A-Za-z0-9_-]{1,64}$/;

export const requestContextMiddleware: RequestHandler = (
  request,
  response,
  next,
) => {
  const requestedId = request.header("X-Correlation-ID");
  const correlationId =
    requestedId && correlationIdPattern.test(requestedId)
      ? requestedId
      : randomUUID();

  response.setHeader("X-Correlation-ID", correlationId);
  next();
};
