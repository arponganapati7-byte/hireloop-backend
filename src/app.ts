
import Fastify from "fastify";
import { authenticate } from "./plugins/auth.js";

const app = Fastify({
  logger: true,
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

// Protected authentication test endpoint.
app.get(
  "/api/v1/auth/me",
  {
    preHandler: authenticate,
  },
  async (request) => {
    return {
      authenticated: true,
      user: {
        id: request.authUser!.id,
      },
    };
  },
);

export default app;
