import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import mongoose from "mongoose";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { parseEnvironment } from "./config/env.js";
import { createAuth } from "./modules/auth/auth.js";

config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

const environment = parseEnvironment(process.env);
await connectDatabase(environment.mongoUri);

const database = mongoose.connection.db;
if (!database) {
  throw new Error("MongoDB connection is not ready.");
}

const auth = createAuth({
  database,
  mongoClient: mongoose.connection.getClient(),
  secret: environment.betterAuthSecret,
  baseUrl: environment.betterAuthUrl,
  webOrigin: environment.webOrigin,
});

const server = createApp({ webOrigin: environment.webOrigin, auth }).listen(
  environment.port,
  () => console.log(`RailwayX API listening on port ${environment.port}`),
);

function shutdown(): void {
  server.close(async () => {
    await disconnectDatabase();
    process.exit(0);
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
