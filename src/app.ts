
import Fastify from "fastify";

const app = Fastify({
  logger: true,
});

app.get("/health", async () => {
  return {
    status: "ok",
    message: "HireLoop Backend is running!",
    timestamp: new Date().toISOString(),
  };
});

export default app;