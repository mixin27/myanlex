import type { PaymentProvider } from './payment-provider.js';
import { TestPaymentProvider } from './test-payment-provider.js';

/**
 * The configured payment provider, if any (MYANLEX_PAYMENT_PROVIDER). A real
 * adapter adds its name and constructor here, with its own settings.
 */
export const PAYMENT_PROVIDER_NAMES = ['none', 'test'] as const;
export type PaymentProviderName = (typeof PAYMENT_PROVIDER_NAMES)[number];

export const paymentProviderLabels: Record<
  Exclude<PaymentProviderName, 'none'>,
  string
> = { test: 'Test provider' };

export function createPaymentProvider(settings: {
  readonly name: PaymentProviderName;
  readonly testSecret?: string | undefined;
  readonly portalUrl?: string | undefined;
}): PaymentProvider | null {
  switch (settings.name) {
    case 'none':
      return null;
    case 'test':
      if (!settings.testSecret || settings.testSecret.length < 32)
        throw new Error(
          'MYANLEX_PAYMENT_TEST_SECRET must be at least 32 characters for the test provider.',
        );
      if (!settings.portalUrl)
        throw new Error('AUTH_PUBLIC_URL is required for the test provider.');
      return new TestPaymentProvider({
        secret: settings.testSecret,
        portalUrl: settings.portalUrl,
      });
  }
}
