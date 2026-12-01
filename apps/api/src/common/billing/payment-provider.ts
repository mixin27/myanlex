/**
 * A payment provider adapter (ADR 0026, "Checkout"). Only the test provider
 * (`test-payment-provider.ts`, never in production) implements it until a
 * real provider is chosen; operators still settle transfers with
 * `pnpm billing:invoices mark-paid` or `billing:payments confirm`. Myanmar wallets and MPU (directly or through an
 * aggregator) take one-time payments confirmed by a signed callback; Stripe
 * needs a non-Myanmar entity. Either way an adapter only collects payment for
 * a MyanLex invoice: pricing, proration and plan changes stay in MyanLex.
 *
 * The callback route (`POST /v1/payments/callback/:provider`) verifies the
 * request with parseCallback. A paid result pays the invoice through
 * recordPayment with method `provider`, the provider name and its reference;
 * the (provider, external_ref) unique indexes make replayed callbacks
 * harmless. To add a provider, implement this interface and register it in
 * `payment-providers.ts`.
 */
export interface PaymentProvider {
  /** Short name stored on payments, e.g. "dinger", "kbzpay", "stripe". */
  readonly name: string;

  /** Starts a payment for an open invoice: a hosted page, deep link or QR. */
  createPayment(invoice: {
    readonly number: string;
    readonly organizationId: string;
    readonly currency: string;
    readonly totalMinor: bigint;
    readonly description: string;
    readonly customerEmail: string;
    readonly returnUrl: string;
  }): Promise<{
    readonly externalRef: string;
    readonly redirectUrl?: string;
    readonly qrPayload?: string;
    readonly expiresAt?: Date;
  }>;

  /**
   * Verifies a callback (signature or hash, replay window) and describes it.
   * Anything unverifiable or irrelevant is `ignored`, never thrown at the
   * provider.
   */
  parseCallback(request: {
    readonly headers: Readonly<Record<string, string | undefined>>;
    readonly rawBody: Buffer;
  }): Promise<
    | {
        readonly kind: 'paid';
        readonly externalRef: string;
        readonly invoiceNumber: string;
        readonly amountMinor: bigint;
        readonly currency: string;
      }
    | {
        /** The customer declined or the provider gave up on the payment. */
        readonly kind: 'failed';
        readonly externalRef: string;
        readonly reason: string;
      }
    | { readonly kind: 'ignored' }
  >;
}
