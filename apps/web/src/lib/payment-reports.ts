import type { PaymentReport, Wallet } from './platform-types';

/** Shared by server and client components (no 'use client'). */
export const walletNames: Record<Wallet, string> = {
  kbzpay: 'KBZPay',
  wavepay: 'WavePay',
  ayapay: 'AYA Pay',
  cbpay: 'CB Pay',
  other: 'Other wallet',
};

export const reportMethod = (
  report: Pick<PaymentReport, 'method' | 'wallet'>,
) =>
  report.method === 'wallet' && report.wallet
    ? walletNames[report.wallet]
    : 'Bank transfer';
