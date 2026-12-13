import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { betterAuth } from "better-auth";
import type { Db, MongoClient } from "mongodb";

export const SESSION_LIFETIME_SECONDS = 60 * 60 * 24 * 7;

export type AuthDependencies = {
  database: Db;
  mongoClient: MongoClient;
  secret: string;
  baseUrl: string;
  webOrigin: string;
  allowSignUp?: boolean;
};

export function createAuth({
  database,
  mongoClient,
  secret,
  baseUrl,
  webOrigin,
  allowSignUp = false,
}: AuthDependencies) {
  return betterAuth({
    appName: "RailwayX",
    baseURL: baseUrl,
    basePath: "/api/v1/auth",
    secret,
    database: mongodbAdapter(database, { client: mongoClient }),
    trustedOrigins: [webOrigin],
    emailAndPassword: {
      enabled: true,
      disableSignUp: !allowSignUp,
      requireEmailVerification: false,
      autoSignIn: false,
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: true,
          defaultValue: "passenger",
          input: false,
        },
        status: {
          type: "string",
          required: true,
          defaultValue: "active",
          input: false,
        },
      },
    },
    session: {
      expiresIn: SESSION_LIFETIME_SECONDS,
      updateAge: 60 * 60 * 24,
    },
    advanced: {
      cookiePrefix: "railwayx",
      useSecureCookies: true,
      disableCSRFCheck: false,
      defaultCookieAttributes: {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
      },
    },
    logger: {
      level: "error",
    },
  });
}
