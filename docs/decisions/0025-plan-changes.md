# 0025 — Plan changes: an approval channel, ready for checkout

Status: accepted.

[0024](0024-plans-and-pricing.md) gave plans prices, but only an operator could
change a workspace's plan (`pnpm billing:assign`). This decision lets a
workspace ask for a plan in the portal, and sets the model for both ways a plan
will change:

- **Approval** (built now): a workspace Owner requests and an operator approves
  or rejects. It stays useful when a payment provider exists: for bank transfers
  and local wallets (KBZPay, WavePay) that can't take recurring card payments,
  and for custom or enterprise plans.
- **Checkout** (later): the Owner pays at a payment provider, and its webhook
  confirms payment and applies the change automatically.

Both channels end in the same step, so limits, statements, the audit log and
billing ([0026](0026-invoices-and-payments.md)) behave the same whichever way a
change came. No money is charged by this change.

## Plan changes

- **One row per requested change** in `plan_changes`, whatever the channel: the
  plan moved from and to, the timing, a note, the requester (with an email
  snapshot), the decision (when, by whom, why) and, once applied, the
  subscription it created. `external_ref` is reserved for a provider's checkout
  id.
- **Statuses:**
  - open: `pending` (approval), `awaiting_payment` (checkout, reserved);
  - closed: `applied`, `rejected` (approval), `cancelled`, `expired` (checkout,
    reserved).
  - Check constraints tie statuses to channels, and closed rows have a decision
    time.
- **One open change per workspace**, by a partial unique index. A second request
  returns 409; concurrent requests can't both succeed.
- **Who and what:** members with `billing.manage` (reserved for this in 0024;
  Owners hold it) can request a public, unarchived plan other than the current
  one, or Free, and cancel a pending change. Requests and cancellations are
  audited as `billing.plan_change_requested` and `…_cancelled`.

## Timing

- `now` applies when the change is applied.
- `next_month` applies at 00:00 UTC on the 1st of the month after the request.
  If the change is applied after that date, it applies at that moment instead. A
  change never starts in the past, so closed months are never re-priced.
- Since [0026](0026-invoices-and-payments.md), only upgrades may start `now`
  (invoiced for the rest of the month); downgrades, Free and currency changes
  start on the 1st, and one applied after its date waits for the next 1st.

## Applying a change

- `applyPlanChange` locks the change (it must be open) and the workspace, then
  calls `assignInTransaction`, the same step `pnpm billing:assign` uses. That
  ends or cancels other subscriptions, refuses archived plans and writes
  `billing.plan_changed`. The change becomes `applied`, linked to the new
  subscription (none for Free), and `billing.plan_change_applied` is recorded.
- If the plan was archived after the request, applying fails and the change
  stays `pending`, so the operator can reject it.
- `pnpm billing:changes list | approve | reject` is the operator side. Rejection
  needs a reason, which the requester sees, and is audited as
  `billing.plan_change_rejected`.

## Notifications

- A request emails `MYANLEX_BILLING_NOTIFY_EMAIL` when it is set.
- A decision emails the requester when the script has `SMTP_*` settings.
- Both are best-effort: mail failures never fail a request or a decision, and
  the API response and script output report `sent`, `failed`, `disabled` or
  `skipped`.

## Change policy

- `plans.change_policy` is `approval` (default) or `self_service`.
  `self_service` means an upgrade that starts now is paid at checkout and
  applies once paid, when a payment provider is configured (see 0026,
  "Checkout"). Without a provider, and for every other change, requests take the
  approval channel.
- It is descriptive, not a term: it can change on a plan that is in use, and the
  0024 immutability trigger ignores it.
- `PaymentProvider` (`common/billing/payment-provider.ts`) is the interface a
  provider implements: start a payment for an invoice and verify its callbacks.

## The checkout channel (implemented with 0026)

- A checkout change starts in `awaiting_payment` with its proration invoice
  issued at once (0026 settled proration: upgrades start immediately and pay for
  the rest of the month).
- Paying that invoice applies the change through `applyPlanChange` in the same
  transaction, without issuing a second invoice.
- A declined payment or a cancellation ends it as `cancelled`; one left unpaid
  for a day becomes `expired`. Either way its invoice is voided.
- Operators can't approve or reject a checkout change; it is decided by payment.

## Not included

- Payment collection, invoices, proration, refunds and trials.
- Automatic approval of any change.
