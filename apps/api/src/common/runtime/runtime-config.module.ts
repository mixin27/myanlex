import { fileURLToPath } from 'node:url';

import type { DynamicModule } from '@nestjs/common';
import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { z } from 'zod';

import {
  API_KEY,
  DATABASE_URL,
  HTTP_PORT,
  RATE_LIMIT_MAX_REQUESTS,
  RATE_LIMIT_WINDOW_MS,
  SERVICE_VERSION,
  REDIS_URL,
  REDIS_PREFIX,
  QUOTAS_ENABLED,
  METRICS_TOKEN,
  USAGE_RETENTION_MONTHS,
  BILLING_NOTIFY_EMAIL,
  BILLING_PAYMENT_INSTRUCTIONS,
  BILLING_ISSUER,
  PAYMENT_PROVIDER,
} from '../tokens.js';
import {
  PAYMENT_PROVIDER_NAMES,
  createPaymentProvider,
  type PaymentProviderName,
} from '../billing/payment-providers.js';
import { usageRetention } from '../../modules/platform/usage-ledger.js';
import {
  describeProblems,
  isProduction,
  productionConfigProblems,
} from './production-config.js';
import { parseTrustProxy } from './trust-proxy.js';

export interface RuntimeConfigOptions {
  readonly metricsToken?: string;
  readonly apiKey?: string;
  readonly databaseUrl?: string;
  readonly rateLimitMaxRequests?: number;
  readonly rateLimitWindowMs?: number;
  readonly serviceVersion?: string;
  readonly redisUrl?: string;
  readonly redisPrefix?: string;
  readonly quotasEnabled?: boolean;
}

const environmentFile = fileURLToPath(
  new URL('../../../.env', import.meta.url),
);

export const runtimeEnvironmentSchema = z
  .object({
    MYANLEX_METRICS_TOKEN: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{32,256}$/)
      .optional(),
    DATABASE_URL: z
      .string()
      .trim()
      .refine(
        (value) =>
          value.startsWith('postgresql://') || value.startsWith('postgres://'),
        'DATABASE_URL must be a PostgreSQL connection URL.',
      )
      .optional(),
    MYANLEX_API_KEY: z.string().trim().min(1).optional(),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }).optional(),
    MYANLEX_REDIS_PREFIX: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,80}$/)
      .default('myanlex'),
    MYANLEX_QUOTAS_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    MYANLEX_BILLING_NOTIFY_EMAIL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.email().max(320).optional(),
    ),
    MYANLEX_BILLING_PAYMENT_INSTRUCTIONS: z
      .string()
      .trim()
      .max(2000)
      .optional(),
    MYANLEX_BILLING_ISSUER_NAME: z.string().trim().max(200).optional(),
    MYANLEX_PAYMENT_PROVIDER: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.enum(PAYMENT_PROVIDER_NAMES).default('none'),
    ),
    MYANLEX_PAYMENT_TEST_SECRET: z.string().optional(),
    MYANLEX_BILLING_ISSUER_ADDRESS: z.string().trim().max(500).optional(),
    MYANLEX_USAGE_RETENTION_MONTHS: z.coerce
      .number()
      .int()
      .min(usageRetention.minimumMonths)
      .default(usageRetention.defaultMonths),
    MYANLEX_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(60),
    MYANLEX_RATE_LIMIT_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1_000)
      .default(60_000),
    MYANLEX_VERSION: z.string().trim().min(1).default('0.0.0'),
    MYANLEX_ENV: z.enum(['development', 'staging', 'production']).optional(),
    MYANLEX_TRUST_PROXY: z
      .string()
      .optional()
      .superRefine((value, context) => {
        try {
          parseTrustProxy(value);
        } catch (error) {
          context.addIssue({
            code: 'custom',
            message: (error as Error).message,
          });
        }
      }),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  })
  .superRefine((environment, context) => {
    if (environment.MYANLEX_QUOTAS_ENABLED && !environment.DATABASE_URL) {
      context.addIssue({
        code: 'custom',
        message: 'Quota enforcement requires DATABASE_URL.',
        path: ['MYANLEX_QUOTAS_ENABLED'],
      });
    }
    if (
      environment.DATABASE_URL === undefined &&
      environment.MYANLEX_API_KEY === undefined
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Either DATABASE_URL or MYANLEX_API_KEY must be configured.',
        path: ['DATABASE_URL'],
      });
    }
  });

type RuntimeEnvironment = z.infer<typeof runtimeEnvironmentSchema>;

export function validateEnvironment(
  environment: Record<string, unknown>,
  options: RuntimeConfigOptions,
): Record<string, unknown> & RuntimeEnvironment {
  const result = runtimeEnvironmentSchema.safeParse({
    ...environment,
    ...(options.metricsToken === undefined
      ? {}
      : { MYANLEX_METRICS_TOKEN: options.metricsToken }),
    ...(options.redisUrl === undefined ? {} : { REDIS_URL: options.redisUrl }),
    ...(options.redisPrefix === undefined
      ? {}
      : { MYANLEX_REDIS_PREFIX: options.redisPrefix }),
    ...(options.quotasEnabled === undefined
      ? {}
      : { MYANLEX_QUOTAS_ENABLED: String(options.quotasEnabled) }),
    ...(options.databaseUrl === undefined
      ? {}
      : { DATABASE_URL: options.databaseUrl }),
    ...(options.apiKey === undefined
      ? {}
      : { MYANLEX_API_KEY: options.apiKey }),
    ...(options.rateLimitMaxRequests === undefined
      ? {}
      : { MYANLEX_RATE_LIMIT_MAX: options.rateLimitMaxRequests }),
    ...(options.rateLimitWindowMs === undefined
      ? {}
      : { MYANLEX_RATE_LIMIT_WINDOW_MS: options.rateLimitWindowMs }),
    ...(options.serviceVersion === undefined
      ? {}
      : { MYANLEX_VERSION: options.serviceVersion }),
  });

  if (!result.success) {
    throw new Error(
      `Invalid API configuration: ${z.prettifyError(result.error)}`,
    );
  }

  const merged = { ...environment, ...result.data };
  if (isProduction(merged)) {
    const problems = productionConfigProblems(merged);
    if (problems.length > 0)
      throw new Error(
        `Invalid production configuration: ${describeProblems(problems)}.`,
      );
  }
  return merged;
}

@Global()
@Module({})
export class RuntimeConfigModule {
  static register(options: RuntimeConfigOptions = {}): DynamicModule {
    return {
      module: RuntimeConfigModule,
      imports: [
        ConfigModule.forRoot({
          cache: true,
          envFilePath: environmentFile,
          // Tests must explicitly supply service URLs, never use local credentials.
          ignoreEnvFile: process.env.NODE_ENV === 'test',
          validate: (environment) => validateEnvironment(environment, options),
        }),
      ],
      providers: [
        {
          provide: METRICS_TOKEN,
          inject: [ConfigService],
          useFactory: (config: ConfigService): string | undefined =>
            config.get<string>('MYANLEX_METRICS_TOKEN'),
        },
        {
          provide: REDIS_URL,
          inject: [ConfigService],
          useFactory: (config: ConfigService): string | undefined =>
            config.get<string>('REDIS_URL'),
        },
        {
          provide: REDIS_PREFIX,
          inject: [ConfigService],
          useFactory: (config: ConfigService): string =>
            config.getOrThrow<string>('MYANLEX_REDIS_PREFIX'),
        },
        {
          provide: QUOTAS_ENABLED,
          inject: [ConfigService],
          useFactory: (config: ConfigService): boolean =>
            config.getOrThrow<boolean>('MYANLEX_QUOTAS_ENABLED'),
        },
        {
          provide: USAGE_RETENTION_MONTHS,
          inject: [ConfigService],
          useFactory: (config: ConfigService): number =>
            config.getOrThrow<number>('MYANLEX_USAGE_RETENTION_MONTHS'),
        },
        {
          provide: PAYMENT_PROVIDER,
          inject: [ConfigService],
          useFactory: (config: ConfigService) =>
            createPaymentProvider({
              name: config.get<PaymentProviderName>(
                'MYANLEX_PAYMENT_PROVIDER',
                'none',
              ),
              testSecret: config.get<string>('MYANLEX_PAYMENT_TEST_SECRET'),
              portalUrl: config.get<string>('AUTH_PUBLIC_URL'),
            }),
        },
        {
          provide: BILLING_ISSUER,
          inject: [ConfigService],
          useFactory: (config: ConfigService) => ({
            name: config.get<string>('MYANLEX_BILLING_ISSUER_NAME') || null,
            // Env files can't hold line breaks: "\n" stands for one.
            address:
              config
                .get<string>('MYANLEX_BILLING_ISSUER_ADDRESS')
                ?.replace(/\\n/g, '\n') || null,
          }),
        },
        {
          provide: BILLING_PAYMENT_INSTRUCTIONS,
          inject: [ConfigService],
          useFactory: (config: ConfigService): string | null =>
            config.get<string>('MYANLEX_BILLING_PAYMENT_INSTRUCTIONS') || null,
        },
        {
          provide: BILLING_NOTIFY_EMAIL,
          inject: [ConfigService],
          useFactory: (config: ConfigService): string | null =>
            config.get<string>('MYANLEX_BILLING_NOTIFY_EMAIL') ?? null,
        },
        {
          provide: API_KEY,
          inject: [ConfigService],
          useFactory: (config: ConfigService): string | undefined =>
            config.get<string>('MYANLEX_API_KEY'),
        },
        {
          provide: DATABASE_URL,
          inject: [ConfigService],
          useFactory: (config: ConfigService): string | undefined =>
            config.get<string>('DATABASE_URL'),
        },
        {
          provide: HTTP_PORT,
          inject: [ConfigService],
          useFactory: (config: ConfigService): number =>
            config.getOrThrow<number>('PORT'),
        },
        {
          provide: SERVICE_VERSION,
          inject: [ConfigService],
          useFactory: (config: ConfigService): string =>
            config.getOrThrow<string>('MYANLEX_VERSION'),
        },
        {
          provide: RATE_LIMIT_MAX_REQUESTS,
          inject: [ConfigService],
          useFactory: (config: ConfigService): number =>
            config.getOrThrow<number>('MYANLEX_RATE_LIMIT_MAX'),
        },
        {
          provide: RATE_LIMIT_WINDOW_MS,
          inject: [ConfigService],
          useFactory: (config: ConfigService): number =>
            config.getOrThrow<number>('MYANLEX_RATE_LIMIT_WINDOW_MS'),
        },
      ],
      exports: [
        METRICS_TOKEN,
        REDIS_URL,
        REDIS_PREFIX,
        QUOTAS_ENABLED,
        USAGE_RETENTION_MONTHS,
        BILLING_NOTIFY_EMAIL,
        BILLING_PAYMENT_INSTRUCTIONS,
        BILLING_ISSUER,
        PAYMENT_PROVIDER,
        API_KEY,
        DATABASE_URL,
        HTTP_PORT,
        RATE_LIMIT_MAX_REQUESTS,
        RATE_LIMIT_WINDOW_MS,
        SERVICE_VERSION,
      ],
    };
  }
}
