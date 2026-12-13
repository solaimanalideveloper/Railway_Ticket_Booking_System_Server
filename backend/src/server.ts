import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { connectDatabase } from "./config/database.js";
import { parseEnvironment } from "./config/env.js";

config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

const environment = parseEnvironment(process.env);
await connectDatabase(environment.mongoUri);

const server = createApp({ webOrigin: environment.webOrigin }).listen(
  environment.port,
  () => {
    console.log(`RailwayX API listening on port ${environment.port}`);
  },
);

function shutdown(): void {
  server.close(() => {
    process.exit(0);
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
