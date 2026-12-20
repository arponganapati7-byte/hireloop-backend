
import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import { z } from "zod";

import { prisma } from "./lib/prisma.js";
import { authenticate } from "./plugins/auth.js";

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

// ==========================================
// VALIDATION
// ==========================================

const onboardingSchema = z.discriminatedUnion("role", [
  z.object({
    role: z.literal("job-seeker"),
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().max(100).optional(),
  }),

  z.object({
    role: z.literal("employer"),
    companyName: z.string().trim().min(1).max(180),
    companyWebsite: z
      .union([z.url(), z.literal("")])
      .optional()
      .transform((value) => value || null),
  }),
]);

// ==========================================
// HELPERS
// ==========================================

function createCompanySlug(companyName: string): string {
  const normalizedName = companyName
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 180)
    .replace(/-+$/g, "");

  const baseSlug = normalizedName || "company";
  const suffix = randomUUID().slice(0, 8);

  return `${baseSlug}-${suffix}`;
}

// ==========================================
// HEALTH
// ==========================================

app.get("/health", async () => {
  return {
    status: "ok",
    message: "HireLoop Backend is running!",
    timestamp: new Date().toISOString(),
  };
});

// ==========================================
// AUTH: CURRENT USER
// ==========================================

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

// ==========================================
// AUTH: PROFILE ONBOARDING
// ==========================================

app.post(
  "/api/v1/auth/onboarding",
  {
    preHandler: authenticate,
  },
  async (request, reply) => {
    const validation = onboardingSchema.safeParse(request.body);

    if (!validation.success) {
      return reply.code(400).send({
        error: "Validation failed",
        code: "VALIDATION_ERROR",
        issues: validation.error.issues,
      });
    }

    const userId = request.authUser!.id;
    const data = validation.data;

    try {
      const result = await prisma.$transaction(async (tx) => {
        // Serialize onboarding attempts for this authenticated user.
        // Return an integer instead of PostgreSQL's unsupported void type.
        await tx.$queryRaw`
          SELECT 1::integer AS lock_acquired
          FROM (
            SELECT pg_advisory_xact_lock(
              hashtextextended(${userId}, 0)
            )
          ) AS advisory_lock
        `;
        

        // Check whether either role profile already exists.
        const [existingSeeker, existingEmployer] = await Promise.all([
          tx.seekerProfile.findUnique({
            where: { userId },
            select: { id: true },
          }),

          tx.employerProfile.findUnique({
            where: { userId },
            select: { id: true },
          }),
        ]);

        if (existingSeeker && existingEmployer) {
          return { status: "conflict" as const };
        }

        if (existingSeeker || existingEmployer) {
          return { status: "already-onboarded" as const };
        }

        if (data.role === "job-seeker") {
          const profile = await tx.seekerProfile.create({
            data: {
              userId,
              firstName: data.firstName,
              lastName: data.lastName || null,
            },
            select: {
              id: true,
              firstName: true,
              lastName: true,
            },
          });

          return {
            status: "created" as const,
            role: "job-seeker" as const,
            profile,
          };
        }

        const company = await tx.company.create({
          data: {
            createdByUserId: userId,
            name: data.companyName,
            slug: createCompanySlug(data.companyName),
            website: data.companyWebsite,
          },
          select: {
            id: true,
            name: true,
            slug: true,
            website: true,
          },
        });

        const employerProfile = await tx.employerProfile.create({
          data: {
            userId,
            companyId: company.id,
          },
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
        });

        return {
          status: "created" as const,
          role: "employer" as const,
          profile: employerProfile,
        };
      });

      if (result.status === "conflict") {
        return reply.code(409).send({
          error: "Profile conflict",
          code: "PROFILE_ROLE_CONFLICT",
          message: "Your account has conflicting role profiles.",
        });
      }

      if (result.status === "already-onboarded") {
        return reply.code(409).send({
          error: "Already onboarded",
          code: "PROFILE_ALREADY_EXISTS",
          message: "Your account already has a role profile.",
        });
      }

      return reply.code(201).send({
        success: true,
        message: "Your profile was created successfully.",
        user: {
          id: userId,
          role: result.role,
          profile: result.profile,
        },
      });
    } catch (error) {
      // Handle database uniqueness conflicts safely.
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
      ) {
        return reply.code(409).send({
          error: "Profile conflict",
          code: "PROFILE_ALREADY_EXISTS",
          message: "A profile already exists for this account.",
        });
      }

      request.log.error(
        { err: error, userId },
        "Profile onboarding failed.",
      );

      throw error;
    }
  },
);

export default app;
