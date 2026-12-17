-- Strict write order for the audit log: entries in one transaction can share a timestamp.
-- AlterTable
ALTER TABLE "audit_entries" ADD COLUMN     "seq" BIGSERIAL NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "audit_entries_seq_key" ON "audit_entries"("seq");

