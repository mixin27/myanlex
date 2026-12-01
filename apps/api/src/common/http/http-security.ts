import helmet from '@fastify/helmet';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

export async function configureHttpSecurity(
  application: NestFastifyApplication,
): Promise<void> {
  await application.register(helmet, {
    contentSecurityPolicy: false,
    // HTTPS termination and domain-wide HSTS belong to the deployment edge.
    strictTransportSecurity: false,
    xFrameOptions: { action: 'deny' },
  });
  const server = application.getHttpAdapter().getInstance();
  server.addHook('onRequest', (_request, reply, done) => {
    reply.header(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()',
    );
    // Scalar/Swagger load scripts. Do not impose a global unsafe-inline policy.
    reply.header(
      'Content-Security-Policy',
      "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
    );
    done();
  });
  server.addHook('onSend', (_request, reply, _payload, done) => {
    const contentType = String(reply.getHeader('content-type') ?? '');
    if (contentType.includes('json')) {
      reply.header(
        'Content-Security-Policy',
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      );
      // Responses may contain submitted text, key material or account data.
      reply.header('Cache-Control', 'private, no-store');
    }
    done();
  });
}

/** 1 MiB: the default for every route without an override below. */
export const DEFAULT_BODY_LIMIT = 1_048_576;

/**
 * Routes that accept more than the default body. A payment report carries a
 * base64 receipt of up to 2 MiB (about 2.7 MiB encoded).
 */
export const BODY_LIMITS: Readonly<Record<string, number>> = {
  'POST /v1/platform/organizations/:organizationId/billing/invoices/:number/payment-reports': 3_145_728,
  // Provider callbacks are small; refuse anything larger early.
  'POST /v1/payments/callback/:provider': 65_536,
};

/** Must run before routes are registered (before `init`). */
export function configureBodyLimits(application: NestFastifyApplication) {
  application
    .getHttpAdapter()
    .getInstance()
    .addHook('onRoute', (route) => {
      const methods = Array.isArray(route.method)
        ? route.method
        : [route.method];
      for (const method of methods) {
        const limit = BODY_LIMITS[`${method} ${route.url}`];
        if (limit) route.bodyLimit = limit;
      }
    });
}
