import express from "express";
import { toNodeHandler } from "better-auth/node";
import helmet from "helmet";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import type { createAuth } from "./modules/auth/auth.js";
import { createCorsMiddleware } from "./middleware/cors.js";
import { createCsrfOriginMiddleware } from "./middleware/csrf-origin.js";
import { errorHandler } from "./middleware/error-handler.js";
import { notFoundHandler } from "./middleware/not-found.js";
import { requestContextMiddleware } from "./middleware/request-context.js";
import healthRoutes from "./routes/health.routes.js";

type AppOptions = {
  webOrigin: string;
  auth?: ReturnType<typeof createAuth>;
};

export function createApp({ webOrigin, auth }: AppOptions): express.Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(createCorsMiddleware(webOrigin));
  app.use(requestContextMiddleware);
  app.use("/api/v1", createCsrfOriginMiddleware([webOrigin]));

  if (auth) {
    app.use("/api/v1/auth", createAuthRouter(auth));
    app.use("/api/v1/auth", (request, response, next) => {
      if (request.method === "GET" && request.path === "/ok") {
        next();
        return;
      }

      response.status(404).json({
        error: {
          code: "NOT_FOUND",
          message: "The requested resource was not found.",
          correlationId: String(response.getHeader("X-Correlation-ID")),
        },
      });
    });
    app.all("/api/v1/auth/*splat", toNodeHandler(auth));
  }

  app.use(express.json({ limit: "1mb" }));
  app.use(healthRoutes);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
