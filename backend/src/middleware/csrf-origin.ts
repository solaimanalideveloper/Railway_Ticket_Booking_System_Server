import type { RequestHandler } from "express";

const unsafeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function createCsrfOriginMiddleware(
  trustedOrigins: readonly string[],
): RequestHandler {
  return (request, response, next) => {
    if (!unsafeMethods.has(request.method)) {
      next();
      return;
    }

    if (
      request.method === "POST" &&
      request.path === "/payments/sslcommerz/ipn"
    ) {
      next();
      return;
    }

    const origin = request.get("Origin");
    const fetchSite = request.get("Sec-Fetch-Site");
    const trusted =
      origin !== undefined
        ? trustedOrigins.includes(origin)
        : fetchSite !== "cross-site";

    if (trusted) {
      next();
      return;
    }

    response.status(403).json({
      error: {
        code: "CSRF_ORIGIN_INVALID",
        message: "The request origin is not trusted.",
        correlationId: String(response.getHeader("X-Correlation-ID")),
      },
    });
  };
}
