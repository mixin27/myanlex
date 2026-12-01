# 0026 — Invoices, payments and proration

Status: accepted. Supersedes the billing timing of
[0024](0024-plans-and-pricing.md) ("a month is billed in full on the plan in
effect at its end").

MyanLex has plans, priced statements and plan-change requests
([0024](0024-plans-and-pricing.md), [0025](0025-plan-changes.md)), but no way to
say what a workspace owes or record that it paid. This decision adds
MyanLex-issued invoices that any payment method can settle, a proration rule for
mid-month upgrades, and what happens when an invoice goes unpaid.

## What the payment landscape requires

- **Stripe** doesn't onboard businesses registered in Myanmar. Using it needs a
  company and bank account in a supported country, and Myanmar-related payments
  may face sanctions review. Recurring card billing through Stripe is therefore
  not available to MyanLex yet.
- **Myanmar wallets and cards** (KBZPay, WavePay, AYA Pay, MPU) are one-time,
  pay-per-order payments: QR codes, redirects or app-to-app, confirmed by a
  signed callback (WavePay signs requests with an HMAC-SHA256 hash and a
  merchant secret). There is no stored payment method to charge each month, so
  the customer approves every payment. They can be reached one by one or through
  an aggregator such as Dinger, which offers one API for all of them for a
  monthly fee, but its card flows can't be tested before going live.
- **So billing can't depend on a provider.** MyanLex issues invoices and decides
  what is owed; a provider, a bank transfer or (later) a saved Stripe card only
  collects payment for an invoice.

## Billing model

- **Base fees are prepaid per UTC month; overage is billed in arrears.** The
  monthly invoice, issued on the 1st, holds the month's base fee for the plan in
  effect that day and the overage of the month just closed, copied from its
  closed statement (still priced on the plan in effect at that month's end).
- **Upgrades start immediately** (on approval) and issue a **proration invoice**
  for the rest of the month:
  - from Free or a zero-fee plan: `fee × remainingDays ÷ daysInMonth`;
  - from a paid plan in the same currency:
    `(newFee − oldFee) × remainingDays ÷ daysInMonth`.
  - Days are UTC calendar days and include the start day. Amounts are integer
    minor units rounded half up. A change starting on the 1st isn't prorated;
    the monthly invoice covers it.
- **Downgrades, moves to Free and currency changes start on the 1st** of a
  month, with no refunds or credits; the month is already paid. The API refuses
  `now` for them. One approved after its requested date waits for the next 1st.
  Prorating across currencies isn't possible, hence the currency rule.
- **Statements stay the usage record.** Their stored charges are unchanged; the
  portal labels them "usage pricing", and invoices are what is owed.
- `pnpm billing:assign` remains a raw operator tool and issues no invoice.

## Invoices

- **Numbering:** `MLX-<year>-<6 digits>`, gap-free per year. The next number
  comes from a locked `invoice_sequences` row in the issuing transaction, so a
  rolled-back issue doesn't use a number.
- **Immutable once issued:** triggers reject changes to an invoice's identity,
  period, currency or amounts, to its lines and to payments, and any deletion
  except with the organization. A deferred constraint trigger checks at commit
  that the lines add up to the subtotal, so lines can't be added later.
- **Statuses:** `open`, `paid` or `void` (with a reason). Only an open invoice
  changes. Mistakes are voided, not edited.
- **Monthly issuing is idempotent:** one monthly invoice per organization, month
  and currency (two only around a currency change), enforced by a partial unique
  index. A workspace whose previous month has usage but no closed statement
  waits until `usage:close-month` has run.

## Payments

- A payment settles an invoice in full: the amount and currency must match.
  Partial payments aren't supported yet.
- `method` is `bank_transfer`, `cash` or `provider`. Provider payments carry the
  provider name and its reference, unique together, so a replayed callback can't
  pay twice.
- `recordPayment` is the single entry point: operators call it through
  `pnpm billing:invoices mark-paid`, and provider callbacks will call it later.
- Payments and voids are audited (`billing.invoice_paid`,
  `billing.invoice_voided`), as is issuing (`billing.invoice_issued`).

## Dunning

- Invoices are due 7 days after issue. `pnpm billing:dunning` (daily) emails the
  billing contacts (see Billing details below): the invoice on the day of issue,
  then reminders on days 3 and 6.
- Once overdue, the workspace moves to Free (its limits apply), recorded as
  `billing.suspended_for_nonpayment`, and the invoice remembers the plan. Paying
  it restores that plan immediately (`billing.plan_restored`) unless the
  workspace has since chosen another plan or the plan was archived. A month
  already invoiced isn't charged again.
- Each reminder and the suspension happen once, so the job is safe to rerun.

## Billing details (addendum)

Added after the first release of invoicing:

- **Bill-to snapshot:** each invoice stores the bill-to details in effect when
  it is issued (`invoices.bill_to`: legal name or workspace name, address, tax
  ID and a PO or reference note). It is part of the immutable record, so
  `invoices_guard()` refuses changes to it like the amounts. Later edits apply
  only to new invoices.
- **Recipients:** invoice mail goes to the workspace's confirmed billing emails
  (at most three), or to members with `billing.manage` when there are none. An
  address must be confirmed from an emailed link first. A typo can't then
  silently swallow invoices, and MyanLex can't be used to mail arbitrary
  addresses.

## Payment reports (addendum)

Added so customers paying by transfer don't need to email ops:

- **A workspace reports, an operator decides.** A `billing.manage` member
  reports a transfer for an open invoice (method, wallet, reference, date paid,
  optional note and receipt). `pnpm billing:payments confirm` records the
  payment through `recordPayment`, so the invoice, plan restore, audit and
  receipt behave as for `mark-paid`; `reject` needs a reason that the workspace
  sees and receives by email. Reports never mark an invoice paid by themselves.
- **One waiting report per invoice**, enforced by a partial unique index. Any
  payment recorded for the invoice closes its waiting report as confirmed;
  voiding withdraws it.
- **Grace:** while a report waits, dunning sends no reminders and suspends no
  earlier than 3 days after the report. A customer can't hold off suspension
  indefinitely: one waiting report at a time, and the grace runs from when it
  was made.
- **Wallets are a method:** `payments.method` gains `wallet` (KBZPay, WavePay,
  AYA Pay, CB Pay or another wallet, named in the note) for person-to-merchant
  wallet transfers. Provider payments stay `provider`.
- **Receipts are stored in Postgres** (bytea, at most 2 MiB; JPEG, PNG or PDF
  identified by their signatures), so backups include them and no object storage
  is needed. They're served only as attachments with `nosniff`, and
  `usage:cleanup` clears them after the usage retention period.

## Invoice PDFs (addendum)

- **Generated on the server** with pdfkit, so the same document is attached to
  the issue email, reminders and receipts, downloaded from the portal and saved
  by operators. Paid invoices are stamped PAID and list the payment; there is no
  separate receipt document.
- **Rendered on demand from the stored invoice**, not stored: the invoice row is
  already immutable, so the PDF can't drift from it. Only the issuer details
  (`MYANLEX_BILLING_ISSUER_*`) and payment instructions come from configuration
  at render time.
- **Myanmar text** (bill-to names and addresses) is set in Noto Sans Myanmar
  (SIL OFL 1.1, from `@fontsource/noto-sans-myanmar`), choosing its Myanmar,
  Latin or Latin Extended file per character; fontkit shapes medials, kinzi and
  stacked consonants correctly. Text is embedded with ToUnicode maps, so it can
  be searched and copied.
- **Best effort in mail:** a PDF that fails to render never blocks the email.

## Checkout (addendum)

Built ahead of a real provider, so adding one is an adapter and configuration:

- **Attempts:** `payment_attempts` records each invoice sent to a provider
  (reference, amount, currency, redirect URL or QR payload, expiry). Pay now
  reuses a pending attempt with time left, else asks the provider for a new one.
  Provider calls happen outside database transactions.
- **Callbacks:** `POST /v1/payments/callback/:provider` is public; the adapter
  verifies the signature over the raw body (64 KiB limit, rate-limited by
  address). Anything unverifiable or irrelevant gets 200 and changes nothing; a
  database failure gets 503 so the provider retries.
  - **Paid:** `recordPayment` with method `provider` (idempotent by attempt and
    by the `(provider, external_ref)` keys), then a waiting checkout plan change
    is applied in the same transaction, and the receipt is emailed with the PDF.
  - **Mismatch** (amount, currency or invoice differ from the attempt): not
    recorded, logged for reconciliation.
  - **Late** (money for an invoice no longer open, for example voided after an
    expired checkout): not recorded, logged as needing a refund by hand. Two
    attempts paid for one invoice end the same way.
  - **Failed:** the attempt fails; a checkout plan change is cancelled and its
    invoice voided.
- **Expiry:** `pnpm payments:expire` (every 15 minutes and in `ops:daily`)
  expires attempts past their time and checkout plan changes unpaid for a day.
- **Dunning** never mails or suspends for a checkout's invoice while it waits.
- **The test provider** (`MYANLEX_PAYMENT_PROVIDER=test`, refused in production)
  sends customers to the portal's test checkout page, whose Approve and Decline
  buttons produce HMAC-SHA256-signed callbacks (5-minute window) handled exactly
  like a real provider's.

### Adding a provider

1. Implement `PaymentProvider` (`common/billing/payment-provider.ts`):
   `createPayment` returns a reference and a redirect URL or QR payload;
   `parseCallback` verifies the provider's signature or hash over the raw body,
   checks its replay window, and returns `paid`, `failed` or `ignored`. Never
   throw at the provider.
2. Register it in `common/billing/payment-providers.ts` with its settings, and
   add those to the runtime configuration and `config:check`.
3. Give the provider the callback URL
   `https://<api>/v1/payments/callback/<name>`.
4. Test it like `test/test-payment-provider.test.ts` (signatures, tampering,
   replays) and `test/checkout.postgres.test.ts` (paid, failed, late, expiry).
   Callbacks are JSON or plain text; a provider posting form data needs a body
   parser for that route.

## Adapters

`PaymentProvider` (`common/billing/payment-provider.ts`) is the contract for a
provider: create a payment for an invoice (hosted page, deep link or QR), and
verify its callback into `paid`, `failed` or `ignored`. Planned adapters, once
chosen:

- **Myanmar:** an aggregator (Dinger) or KBZPay and WavePay directly. Each
  invoice gets Pay now, and `self_service` plans get checkout (0025).
- **Stripe**, once a non-Myanmar entity exists: hosted payment for invoices, and
  a saved card to pay monthly invoices automatically.

## Not included

- Any provider adapter; partial payments; credit notes and refunds; taxes.
