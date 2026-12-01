export const MYANLEX_APPLICATION = Symbol('MYANLEX_APPLICATION');
export const API_KEY = Symbol('API_KEY');
export const DATABASE_URL = Symbol('DATABASE_URL');
export const HTTP_PORT = Symbol('HTTP_PORT');
export const PLATFORM_REPOSITORY = Symbol('PLATFORM_REPOSITORY');
export const RATE_LIMIT_MAX_REQUESTS = Symbol('RATE_LIMIT_MAX_REQUESTS');
export const RATE_LIMIT_WINDOW_MS = Symbol('RATE_LIMIT_WINDOW_MS');
export const SERVICE_VERSION = Symbol('SERVICE_VERSION');
export const REDIS_URL = Symbol('REDIS_URL');
export const REDIS_PREFIX = Symbol('REDIS_PREFIX');
export const QUOTAS_ENABLED = Symbol('QUOTAS_ENABLED');
export const METRICS_TOKEN = Symbol('METRICS_TOKEN');
export const USAGE_RETENTION_MONTHS = Symbol('USAGE_RETENTION_MONTHS');
export const BILLING_NOTIFY_EMAIL = Symbol('BILLING_NOTIFY_EMAIL');
export const BILLING_PAYMENT_INSTRUCTIONS = Symbol(
  'BILLING_PAYMENT_INSTRUCTIONS',
);
/** { name, address } printed on invoice PDFs (MYANLEX_BILLING_ISSUER_*). */
export const BILLING_ISSUER = Symbol('BILLING_ISSUER');
/** The configured PaymentProvider, or null (MYANLEX_PAYMENT_PROVIDER). */
export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
/** Checkouts (payment attempts), or null without a database. */
export const CHECKOUTS = Symbol('CHECKOUTS');
