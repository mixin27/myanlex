import { createHash } from 'node:crypto';

import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import type { PaymentProvider } from '../../common/billing/payment-provider.js';
import { paymentProviderLabels } from '../../common/billing/payment-providers.js';
import { TestPaymentProvider } from '../../common/billing/test-payment-provider.js';
import { RATE_LIMIT_STORE } from '../../common/rate-limit/rate-limit.store.js';
import type { RateLimitStore } from '../../common/rate-limit/rate-limit.store.js';
import { RateLimitExceededException } from '../../common/rate-limit/rate-limit-exceeded.exception.js';
import {
  BILLING_ISSUER,
  BILLING_PAYMENT_INSTRUCTIONS,
  CHECKOUTS,
  PAYMENT_PROVIDER,
} from '../../common/tokens.js';
import { paymentReceived } from '../../infrastructure/database/billing-mail.js';
import {
  CheckoutError,
  type AttemptView,
  type CallbackOutcome,
  type Checkouts,
} from '../../infrastructure/database/checkouts.js';
import { invoiceAttachment } from '../../infrastructure/database/invoice-attachment.js';
import { PlanAdminError } from '../../infrastructure/database/plan-admin.js';
import { AccountAuthService } from '../account-auth/account-auth.service.js';
import type { AuditActor } from './audit.js';
import { requireOrganizationPermission } from './organization-access.js';
import {
  WORKSPACE_REPOSITORY,
  type WorkspaceRepository,
} from './workspace.repository.js';

const presentAttempt = (attempt: AttemptView) => ({
  provider: attempt.provider,
  invoiceNumber: attempt.invoiceNumber,
  status: attempt.status,
  amountMinor: attempt.amountMinor.toString(),
  currency: attempt.currency,
  redirectUrl: attempt.redirectUrl,
  qrPayload: attempt.qrPayload,
  expiresAt: attempt.expiresAt.toISOString(),
});

function failure(cause: unknown): never {
  if (cause instanceof HttpException) throw cause;
  if (cause instanceof CheckoutError)
    throw cause.code === 'not_found'
      ? new NotFoundException(cause.message)
      : new ConflictException(cause.message);
  if (cause instanceof PlanAdminError)
    throw new ConflictException(cause.message);
  throw new ServiceUnavailableException(
    'Payments are temporarily unavailable.',
  );
}

/**
 * Online payment of invoices (ADR 0026, "Checkout"): starting a payment with
 * the configured provider, its verified callbacks, and the test provider's
 * checkout page. Without a provider every route here answers 409/404.
 */
@Injectable()
export class CheckoutService {
  private readonly log = new Logger('PaymentCallback');

  constructor(
    @Inject(WORKSPACE_REPOSITORY)
    private readonly workspace: WorkspaceRepository,
    @Inject(PAYMENT_PROVIDER)
    private readonly provider: PaymentProvider | null,
    @Inject(CHECKOUTS) private readonly checkouts: Checkouts | null,
    @Inject(AccountAuthService) private readonly accounts: AccountAuthService,
    @Inject(RATE_LIMIT_STORE) private readonly rateLimits: RateLimitStore,
    @Inject(BILLING_PAYMENT_INSTRUCTIONS)
    private readonly paymentInstructions: string | null,
    @Inject(BILLING_ISSUER)
    private readonly issuer: { name: string | null; address: string | null },
  ) {}

  /** What the portal shows: whether invoices can be paid online, and how. */
  available() {
    if (!this.provider || !this.checkouts) return null;
    return {
      provider: this.provider.name,
      label:
        paymentProviderLabels[
          this.provider.name as keyof typeof paymentProviderLabels
        ] ?? this.provider.name,
    };
  }

  private ready() {
    if (!this.provider || !this.checkouts)
      throw new ConflictException('Online payment is not available.');
    return { provider: this.provider, checkouts: this.checkouts };
  }

  /** Starts (or resumes) paying an open invoice; billing.manage. */
  async pay(actor: AuditActor, organizationId: string, number: string) {
    await requireOrganizationPermission(
      this.workspace,
      actor.userId,
      organizationId,
      'billing.manage',
    );
    return presentAttempt(await this.start(actor, organizationId, number));
  }

  /** Used by plan changes too; the caller has checked billing.manage. */
  start(actor: AuditActor, organizationId: string, number: string) {
    const { provider, checkouts } = this.ready();
    const returnUrl = new URL(
      `/billing/invoices/${number}`,
      this.accounts.publicURL ?? 'http://localhost',
    );
    returnUrl.searchParams.set('organization', organizationId);
    return checkouts
      .start({
        organizationId,
        invoiceNumber: number,
        provider,
        userId: actor.userId,
        customerEmail: actor.email,
        returnUrl: returnUrl.toString(),
      })
      .catch(failure);
  }

  /**
   * A provider's callback. Unverifiable or irrelevant requests get 200 and
   * change nothing; a database failure gets 503 so the provider retries.
   */
  async callback(
    name: string,
    request: {
      readonly headers: Readonly<Record<string, string | undefined>>;
      readonly rawBody: Buffer | undefined;
      readonly ip: string;
    },
  ) {
    if (!this.provider || !this.checkouts || this.provider.name !== name)
      throw new NotFoundException('Unknown payment provider.');
    const decision = await this.rateLimits.consume(
      createHash('sha256')
        .update(`payment-callback:${request.ip}`)
        .digest('base64url'),
    );
    if (!decision.allowed)
      throw new RateLimitExceededException(decision.retryAfterSeconds);
    return this.receive({
      headers: request.headers,
      rawBody: request.rawBody ?? Buffer.alloc(0),
    });
  }

  private async receive(request: {
    readonly headers: Readonly<Record<string, string | undefined>>;
    readonly rawBody: Buffer;
  }) {
    const { provider, checkouts } = this.ready();
    const result = await provider.parseCallback(request);
    let outcome: CallbackOutcome | { outcome: 'ignored' };
    try {
      outcome =
        result.kind === 'paid'
          ? await checkouts.complete(provider.name, result)
          : result.kind === 'failed'
            ? await checkouts.fail(provider.name, result)
            : { outcome: 'ignored' };
    } catch (cause) {
      this.log.error({
        event: 'payment_callback_failed',
        provider: provider.name,
      });
      failure(cause);
    }
    // Never the payload: references and amounts only.
    const entry = {
      event: 'payment_callback',
      provider: provider.name,
      outcome: outcome.outcome,
      ...('invoiceNumber' in outcome ? { invoice: outcome.invoiceNumber } : {}),
      ...(outcome.outcome === 'paid'
        ? { invoice: outcome.invoice.number }
        : {}),
    };
    // A late payment took money for an invoice that's no longer open.
    if (outcome.outcome === 'late' || outcome.outcome === 'mismatch')
      this.log.warn({ ...entry, action: 'refund or reconcile by hand' });
    else this.log.log(entry);
    if (outcome.outcome === 'paid') await this.sendReceipt(outcome);
    return { received: true, outcome: outcome.outcome };
  }

  private async sendReceipt(
    paid: Extract<CallbackOutcome, { outcome: 'paid' }>,
  ) {
    const context = {
      portalUrl: this.accounts.publicURL,
      paymentInstructions: this.paymentInstructions ?? undefined,
    };
    const message = paymentReceived(paid.invoice, paid.restored, context);
    const attachment = await invoiceAttachment(
      paid.invoice,
      {
        paymentInstructions: this.paymentInstructions,
        issuerName: this.issuer.name,
        issuerAddress: this.issuer.address,
      },
      () =>
        this.log.warn({
          event: 'invoice_pdf_failed',
          invoice: paid.invoice.number,
        }),
    );
    const recipients = await this.checkouts!.contacts(
      paid.invoice.organizationId,
    );
    for (const to of recipients)
      await this.accounts.sendMail({
        to,
        ...message,
        ...(attachment ? { attachments: [attachment] } : {}),
      });
  }

  private test() {
    const { provider, checkouts } = this.ready();
    if (!(provider instanceof TestPaymentProvider))
      throw new NotFoundException('Not found.');
    return { provider, checkouts };
  }

  /** The test checkout page's attempt; billing.read. */
  async testAttempt(userId: string, organizationId: string, ref: string) {
    const { provider, checkouts } = this.test();
    await requireOrganizationPermission(
      this.workspace,
      userId,
      organizationId,
      'billing.read',
    );
    const attempt = await checkouts
      .attempt(organizationId, provider.name, ref)
      .catch(failure);
    if (!attempt) throw new NotFoundException('Payment not found.');
    return presentAttempt(attempt);
  }

  /**
   * The test checkout page's Approve and Decline buttons: a signed callback,
   * handled exactly as one arriving at the public callback route.
   */
  async testDecide(
    actor: AuditActor,
    organizationId: string,
    ref: string,
    decision: 'approve' | 'decline',
  ) {
    const { provider, checkouts } = this.test();
    await requireOrganizationPermission(
      this.workspace,
      actor.userId,
      organizationId,
      'billing.manage',
    );
    const attempt = await checkouts
      .attempt(organizationId, provider.name, ref)
      .catch(failure);
    if (!attempt) throw new NotFoundException('Payment not found.');
    if (attempt.status !== 'pending')
      throw new ConflictException(`This payment is already ${attempt.status}.`);
    const result = await this.receive(
      provider.callback({
        ref,
        invoice: attempt.invoiceNumber,
        amountMinor: attempt.amountMinor.toString(),
        currency: attempt.currency,
        status: decision === 'approve' ? 'paid' : 'failed',
      }),
    );
    return { ...result, invoiceNumber: attempt.invoiceNumber };
  }
}
