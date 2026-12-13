import mongoose from "mongoose";

export async function connectDatabase(mongoUri: string): Promise<void> {
  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
  } catch (error) {
    const reason = error instanceof Error ? error.name : "UnknownError";
    throw new Error(
      `MongoDB connection failed (${reason}). Check MONGODB_URI and database availability.`,
    );
  }
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
