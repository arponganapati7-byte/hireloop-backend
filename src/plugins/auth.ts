
import {
  createRemoteJWKSet,
  jwtVerify,
} from "jose";
import type {
  FastifyReply,
  FastifyRequest,
} from "fastify";
import { env } from "../config/env.js";

export interface AuthenticatedUser {
  id: string;
}

declare module "fastify" {
  interface FastifyRequest {
    authUser: AuthenticatedUser | null;
  }
}

// Create the remote JWKS resolver once and reuse it.
const jwks = createRemoteJWKSet(
  new URL(env.NEON_AUTH_JWKS_URL),
);

// Neon Managed Auth issuer.
const issuer = new URL(env.NEON_AUTH_BASE_URL).origin;

export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const authorization = request.headers.authorization;

  if (!authorization) {
    reply.code(401).send({
      error: "Unauthorized",
      message: "Authentication token is required.",
    });
    return;
  }

  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    reply.code(401).send({
      error: "Unauthorized",
      message: "Invalid authorization format.",
    });
    return;
  }

  const token = match[1].trim();

  if (!token) {
    reply.code(401).send({
      error: "Unauthorized",
      message: "Authentication token is required.",
    });
    return;
  }

  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer,
      algorithms: ["EdDSA"],
    });

    if (typeof payload.sub !== "string" || !payload.sub) {
      reply.code(401).send({
        error: "Unauthorized",
        message: "Invalid authentication identity.",
      });
      return;
    }

    request.authUser = {
      id: payload.sub,
    };
  } catch {
    reply.code(401).send({
      error: "Unauthorized",
      message: "Invalid or expired authentication token.",
    });
  }
}
