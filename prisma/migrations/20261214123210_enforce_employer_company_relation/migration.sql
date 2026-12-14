/*
  Warnings:

  - A unique constraint covering the columns `[id,companyId]` on the table `employer_profiles` will be added. If there are existing duplicate values, this will fail.
  - Made the column `companyId` on table `employer_profiles` required. This step will fail if there are existing NULL values in that column.

*/
-- DropForeignKey
ALTER TABLE "employer_profiles" DROP CONSTRAINT "employer_profiles_companyId_fkey";

-- DropForeignKey
ALTER TABLE "jobs" DROP CONSTRAINT "jobs_employerProfileId_fkey";

-- DropIndex
DROP INDEX "jobs_employerProfileId_idx";

-- AlterTable
ALTER TABLE "employer_profiles" ALTER COLUMN "companyId" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "employer_profiles_id_companyId_key" ON "employer_profiles"("id", "companyId");

-- CreateIndex
CREATE INDEX "jobs_employerProfileId_companyId_idx" ON "jobs"("employerProfileId", "companyId");

-- AddForeignKey
ALTER TABLE "employer_profiles" ADD CONSTRAINT "employer_profiles_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_employerProfileId_companyId_fkey" FOREIGN KEY ("employerProfileId", "companyId") REFERENCES "employer_profiles"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;
