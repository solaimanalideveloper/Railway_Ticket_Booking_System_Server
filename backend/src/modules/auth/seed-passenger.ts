import { ObjectId, type Db } from "mongodb";
import type { createAuth } from "./auth.js";

type AuthInstance = ReturnType<typeof createAuth>;

export type PassengerSeed = {
  name: string;
  email: string;
  password: string;
};

export async function seedDemoPassenger(
  auth: AuthInstance,
  database: Db,
  passenger: PassengerSeed,
): Promise<void> {
  const name = passenger.name.trim();
  const email = passenger.email.trim().toLowerCase();
  if (name.length === 0 || name.length > 120) {
    throw new Error("DEMO_PASSENGER_NAME must be 1-120 characters.");
  }
  if (
    email.length === 0 ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new Error("DEMO_PASSENGER_EMAIL must be a valid email address.");
  }
  if (passenger.password.length < 8 || passenger.password.length > 128) {
    throw new Error(
      "DEMO_PASSENGER_PASSWORD must be between 8 and 128 characters.",
    );
  }

  const users = database.collection("user");
  const existingUser = await users.findOne({ email });
  if (existingUser) {
    await users.updateOne(
      { _id: existingUser._id },
      { $set: { emailVerified: true, role: "passenger", status: "active" } },
    );
    return;
  }

  const created = await auth.api.signUpEmail({
    body: { name, email, password: passenger.password },
  });
  const userId = new ObjectId(created.user.id);
  const update = await users.updateOne(
    { _id: userId },
    { $set: { emailVerified: true, role: "passenger", status: "active" } },
  );
  if (update.matchedCount !== 1) {
    throw new Error("The demo passenger could not be marked as verified.");
  }
}
