import cors, { type CorsOptions } from "cors";

export function createCorsMiddleware(webOrigin: string) {
  const options: CorsOptions = {
    origin: (origin, callback) => {
      callback(null, origin === webOrigin ? webOrigin : false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Authorization",
      "Content-Type",
      "X-Correlation-ID",
      "X-CSRF-Token",
    ],
    exposedHeaders: ["X-Correlation-ID"],
  };

  return cors(options);
}
