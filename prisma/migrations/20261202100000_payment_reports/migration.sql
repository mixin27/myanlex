-- Customer-reported payments (ADR 0026, "Payment reports"): a workspace says
-- it paid an invoice by bank or wallet transfer, optionally with a receipt
-- file; an operator confirms (recording a payment) or rejects it.

-- Wallet transfers are recorded as what they were.
ALTER TABLE "payments" DROP CONSTRAINT "payments_method_check";
ALTER TABLE "payments" ADD CONSTRAINT "payments_method_check" CHECK (
    ("method" IN ('bank_transfer', 'cash', 'wallet') AND "provider" IS NULL)
    OR ("method" = 'provider' AND "provider" IS NOT NULL AND "external_ref" IS NOT NULL)
);

-- CreateTable
CREATE TABLE "payment_reports" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "method" VARCHAR(16) NOT NULL,
    "wallet" VARCHAR(16),
    "reference" VARCHAR(200) NOT NULL,
    "paid_on" DATE NOT NULL,
    "note" VARCHAR(500),
    "receipt_data" BYTEA,
    "receipt_type" VARCHAR(32),
    "receipt_size" INTEGER,
    "status" VARCHAR(16) NOT NULL DEFAULT 'pending',
    "reported_by_user_id" UUID,
    "reported_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),
    "decided_by" VARCHAR(320),
    "reject_reason" VARCHAR(500),
    "payment_id" UUID,

    CONSTRAINT "payment_reports_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_reports_method_check" CHECK (
        ("method" = 'bank_transfer' AND "wallet" IS NULL)
        OR ("method" = 'wallet' AND "wallet" IN ('kbzpay', 'wavepay', 'ayapay', 'cbpay', 'other'))
    ),
    CONSTRAINT "payment_reports_status_check" CHECK ("status" IN ('pending', 'confirmed', 'rejected', 'cancelled')),
    CONSTRAINT "payment_reports_receipt_check" CHECK (
        "receipt_type" IS NULL OR "receipt_type" IN ('image/jpeg', 'image/png', 'application/pdf')
    ),
    CONSTRAINT "payment_reports_receipt_size_check" CHECK (
        "receipt_size" IS NULL OR ("receipt_size" > 0 AND "receipt_size" <= 2097152)
    ),
    CONSTRAINT "payment_reports_decision_check" CHECK (
        ("status" = 'pending' AND "decided_at" IS NULL)
        OR ("status" <> 'pending' AND "decided_at" IS NOT NULL)
    ),
    CONSTRAINT "payment_reports_rejected_check" CHECK ("status" <> 'rejected' OR "reject_reason" IS NOT NULL),
    CONSTRAINT "payment_reports_confirmed_check" CHECK ("status" <> 'confirmed' OR "payment_id" IS NOT NULL)
);

-- One report waits for review per invoice at a time.
CREATE UNIQUE INDEX "payment_reports_one_pending" ON "payment_reports"("invoice_id") WHERE "status" = 'pending';
CREATE INDEX "payment_reports_invoice_id_reported_at_idx" ON "payment_reports"("invoice_id", "reported_at" DESC);
CREATE INDEX "payment_reports_status_reported_at_idx" ON "payment_reports"("status", "reported_at");
CREATE INDEX "payment_reports_organization_id_idx" ON "payment_reports"("organization_id");
CREATE INDEX "payment_reports_reported_by_user_id_idx" ON "payment_reports"("reported_by_user_id");
CREATE UNIQUE INDEX "payment_reports_payment_id_key" ON "payment_reports"("payment_id");

ALTER TABLE "payment_reports" ADD CONSTRAINT "payment_reports_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payment_reports" ADD CONSTRAINT "payment_reports_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payment_reports" ADD CONSTRAINT "payment_reports_reported_by_user_id_fkey" FOREIGN KEY ("reported_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payment_reports" ADD CONSTRAINT "payment_reports_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
