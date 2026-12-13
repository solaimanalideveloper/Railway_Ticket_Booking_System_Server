import type { ErrorRequestHandler } from "express";

export const errorHandler: ErrorRequestHandler = (
  error,
  _request,
  response,
  next,
) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  response.setHeader("Cache-Control", "no-store");
  if (
    error instanceof SyntaxError &&
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    error.status === 400
  ) {
    response.status(400).json({
      error: {
        code: "VALIDATION_FAILED",
        message: "The request body must be valid JSON.",
        correlationId: String(response.getHeader("X-Correlation-ID")),
      },
    });
    return;
  }

  console.error(
    "Unhandled API error",
    error instanceof Error ? error.name : "UnknownError",
  );
  response.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred.",
      correlationId: String(response.getHeader("X-Correlation-ID")),
    },
  });
};
