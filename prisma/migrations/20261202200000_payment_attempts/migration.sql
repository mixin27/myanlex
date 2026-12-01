-- Payment attempts (ADR 0026, "Checkout"): an invoice sent to a payment
-- provider. A verified callback pays the invoice through recordPayment; the
-- (provider, external_ref) keys make replayed callbacks harmless.

-- CreateTable
CREATE TABLE "payment_attempts" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "provider" VARCHAR(32) NOT NULL,
    "external_ref" VARCHAR(200) NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'pending',
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "redirect_url" VARCHAR(2000),
    "qr_payload" VARCHAR(4000),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),
    "failure_reason" VARCHAR(200),

    CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_attempts_status_check" CHECK ("status" IN ('pending', 'paid', 'failed', 'expired')),
    CONSTRAINT "payment_attempts_completed_check" CHECK (("status" = 'pending') = ("completed_at" IS NULL)),
    CONSTRAINT "payment_attempts_amount_check" CHECK ("amount_minor" > 0),
    CONSTRAINT "payment_attempts_target_check" CHECK ("redirect_url" IS NOT NULL OR "qr_payload" IS NOT NULL)
);

CREATE UNIQUE INDEX "payment_attempts_provider_external_ref_key" ON "payment_attempts"("provider", "external_ref");
CREATE INDEX "payment_attempts_invoice_id_created_at_idx" ON "payment_attempts"("invoice_id", "created_at" DESC);
CREATE INDEX "payment_attempts_organization_id_idx" ON "payment_attempts"("organization_id");
CREATE INDEX "payment_attempts_created_by_user_id_idx" ON "payment_attempts"("created_by_user_id");
-- Expiry scans pending attempts.
CREATE INDEX "payment_attempts_pending_idx" ON "payment_attempts"("expires_at") WHERE "status" = 'pending';

ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
