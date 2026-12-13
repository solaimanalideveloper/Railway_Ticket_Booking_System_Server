import { fromNodeHeaders } from "better-auth/node";
import { isAPIError } from "better-auth/api";
import express, { Router, type Response } from "express";
import type { createAuth } from "./auth.js";

type AuthInstance = ReturnType<typeof createAuth>;

function errorResponse(
  response: Response,
  status: number,
  code: string,
  message: string,
): void {
  response.setHeader("Cache-Control", "no-store");
  response.status(status).json({
    error: {
      code,
      message,
      correlationId: String(response.getHeader("X-Correlation-ID")),
    },
  });
}

function publicUser(user: AuthInstance["$Infer"]["Session"]["user"]) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    role: user.role,
    status: user.status,
  };
}

function copySetCookieHeaders(source: Headers, target: Response): void {
  const cookies = source.getSetCookie();
  if (cookies.length > 0) {
    target.setHeader("Set-Cookie", cookies);
  }
}

function validateCredentials(
  body: unknown,
): { email: string; password: string } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return null;
  }

  const fields = Object.keys(body);
  if (
    fields.some((field) => !["email", "password"].includes(field)) ||
    !("email" in body) ||
    !("password" in body) ||
    typeof body.email !== "string" ||
    typeof body.password !== "string"
  ) {
    return null;
  }

  const email = body.email.trim().toLowerCase();
  if (
    email.length === 0 ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    body.password.length === 0 ||
    body.password.length > 128
  ) {
    return null;
  }

  return { email, password: body.password };
}

export function createAuthRouter(auth: AuthInstance): Router {
  const router = Router();

  router.post(
    "/login",
    express.json({ limit: "16kb" }),
    async (request, response, next) => {
      const credentials = validateCredentials(request.body);
      if (!credentials) {
        errorResponse(
          response,
          422,
          "VALIDATION_FAILED",
          "Email and password are required.",
        );
        return;
      }

      try {
        const result = await auth.api.signInEmail({
          body: { ...credentials, rememberMe: true },
          headers: fromNodeHeaders(request.headers),
          returnHeaders: true,
        });
        const cookieHeader = result.headers
          .getSetCookie()
          .map((cookie) => cookie.split(";")[0])
          .join("; ");
        if (result.response.user.status !== "active") {
          const signOut = await auth.api.signOut({
            headers: new Headers({ cookie: cookieHeader }),
            returnHeaders: true,
          });
          copySetCookieHeaders(signOut.headers, response);
          errorResponse(
            response,
            403,
            "ACCOUNT_DISABLED",
            "This account is disabled.",
          );
          return;
        }

        const session = await auth.api.getSession({
          headers: new Headers({ cookie: cookieHeader }),
        });
        if (!session) {
          throw new Error("Better Auth did not create a passenger session.");
        }

        copySetCookieHeaders(result.headers, response);
        response.setHeader("Cache-Control", "no-store");
        response.status(200).json({
          data: {
            user: publicUser(result.response.user),
            sessionExpiresAt: session.session.expiresAt.toISOString(),
          },
        });
      } catch (error) {
        if (isAPIError(error) && error.statusCode === 401) {
          errorResponse(
            response,
            401,
            "INVALID_CREDENTIALS",
            "The email or password is incorrect.",
          );
          return;
        }

        next(error);
      }
    },
  );

  router.post("/logout", async (request, response, next) => {
    try {
      const result = await auth.api.signOut({
        headers: fromNodeHeaders(request.headers),
        returnHeaders: true,
      });
      copySetCookieHeaders(result.headers, response);
      response.setHeader("Cache-Control", "no-store");
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  router.get("/session", async (request, response, next) => {
    try {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(request.headers),
      });
      response.setHeader("Cache-Control", "no-store");
      if (!session) {
        errorResponse(
          response,
          401,
          "UNAUTHENTICATED",
          "Authentication is required.",
        );
        return;
      }

      if (session.user.status !== "active") {
        errorResponse(
          response,
          403,
          "ACCOUNT_DISABLED",
          "This account is disabled.",
        );
        return;
      }

      response.status(200).json({
        data: {
          user: publicUser(session.user),
          sessionExpiresAt: session.session.expiresAt.toISOString(),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
