
import Fastify from "fastify";
import cors from "@fastify/cors";
import { authenticate } from "./plugins/auth.js";
import { prisma } from "./lib/prisma.js";

const app = Fastify({
  logger: true,
});

// Allow requests from our local Next.js frontend.
app.register(cors, {
  origin: "http://localhost:3000",
  methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Authorization", "Content-Type"],
  credentials: false,
});

// Initialize the request identity property.
app.decorateRequest("authUser", null);

app.get("/health", async () => {
  return {
    status: "ok",
    message: "HireLoop Backend is running!",
    timestamp: new Date().toISOString(),
  };
});

// Return the authenticated user's authoritative role and profile.
app.get(
  "/api/v1/auth/me",
  {
    preHandler: authenticate,
  },
  async (request, reply) => {
    const userId = request.authUser!.id;

    const [seekerProfile, employerProfile] = await Promise.all([
      prisma.seekerProfile.findUnique({
        where: { userId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      }),

      prisma.employerProfile.findUnique({
        where: { userId },
        select: {
          id: true,
          jobTitle: true,
          company: {
            select: {
              id: true,
              name: true,
              slug: true,
              website: true,
            },
          },
        },
      }),
    ]);

    // A user must not have both role profiles.
    if (seekerProfile && employerProfile) {
      request.log.error(
        { userId },
        "User has conflicting seeker and employer profiles.",
      );

      return reply.code(500).send({
        error: "Profile conflict",
        code: "PROFILE_ROLE_CONFLICT",
        message: "Your account has inconsistent profile data.",
      });
    }

    // Authentication succeeded, but onboarding is incomplete.
    if (!seekerProfile && !employerProfile) {
      return reply.code(409).send({
        error: "Profile incomplete",
        code: "PROFILE_INCOMPLETE",
        message: "Your account profile has not been completed.",
      });
    }

    if (seekerProfile) {
      return {
        authenticated: true,
        user: {
          id: userId,
          role: "job-seeker",
          profile: seekerProfile,
        },
      };
    }

    return {
      authenticated: true,
      user: {
        id: userId,
        role: "employer",
        profile: employerProfile,
      },
    };
  },
);

export default app;
