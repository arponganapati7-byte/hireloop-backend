import app from "./app.js";

const start = async (): Promise<void> => {
  try {
    const port = Number(process.env.PORT ?? 3000);
    const host = process.env.HOST ?? "0.0.0.0";

    await app.listen({
      port,
      host,
    });
  } catch (error) {
    app.log.error(error, "Failed to start HireLoop Backend");
    process.exit(1);
  }
};

void start();
