import express from "express";
import helmet from "helmet";
import { createCorsMiddleware } from "./middleware/cors.js";
import { notFoundHandler } from "./middleware/not-found.js";
import { requestContextMiddleware } from "./middleware/request-context.js";
import healthRoutes from "./routes/health.routes.js";

type AppOptions = {
  webOrigin: string;
};

export function createApp({ webOrigin }: AppOptions): express.Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(createCorsMiddleware(webOrigin));
  app.use(requestContextMiddleware);
  app.use(express.json({ limit: "1mb" }));
  app.use(healthRoutes);
  app.use(notFoundHandler);

  return app;
}
