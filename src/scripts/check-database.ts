
import { prisma } from "../lib/prisma.js";

const checkDatabase = async (): Promise<void> => {
  try {
    const result = await prisma.$queryRaw<
      Array<{
        database_name: string;
        current_schema: string;
      }>
    >`
      SELECT
        current_database() AS database_name,
        current_schema() AS current_schema
    `;

    console.log("Database connection successful!");
    console.log(result);
  } catch (error) {
    console.error("Database connection failed:", error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
};

void checkDatabase();
