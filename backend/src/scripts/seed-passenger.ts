import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { parseEnvironment } from "../config/env.js";
import { createAuth } from "../modules/auth/auth.js";
import { seedDemoPassenger } from "../modules/auth/seed-passenger.js";

config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

if (process.env.NODE_ENV === "production") {
  throw new Error("The demo passenger seed command cannot run in production.");
}

const environment = parseEnvironment(process.env);
const name = process.env.DEMO_PASSENGER_NAME;
const email = process.env.DEMO_PASSENGER_EMAIL;
const password = process.env.DEMO_PASSENGER_PASSWORD;
if (!name || !email || !password) {
  throw new Error(
    "DEMO_PASSENGER_NAME, DEMO_PASSENGER_EMAIL, and DEMO_PASSENGER_PASSWORD must be set.",
  );
}

await connectDatabase(environment.mongoUri);
try {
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
    allowSignUp: true,
  });
  await auth.$context;
  await seedDemoPassenger(auth, database, { name, email, password });
  console.log("Demo passenger is ready.");
} finally {
  await disconnectDatabase();
}
