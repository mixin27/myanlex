import { Controller, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { Public } from '../../common/auth/public.decorator.js';
import { CheckoutService } from './checkout.service.js';

interface CallbackRequest {
  readonly headers: Record<string, string | string[] | undefined>;
  readonly rawBody?: Buffer;
  readonly ip: string;
}

/**
 * Payment provider callbacks (ADR 0026, "Checkout"). Public: the provider's
 * signature is the authentication, checked by its adapter against the raw
 * body. Answers 200 for anything it can't use, so providers stop retrying.
 */
@Controller('payments')
@Public()
export class PaymentCallbackController {
  constructor(
    @Inject(CheckoutService) private readonly checkout: CheckoutService,
  ) {}

  @Post('callback/:provider')
  @HttpCode(200)
  callback(
    @Param('provider') provider: string,
    @Req() request: CallbackRequest,
  ) {
    const headers: Record<string, string | undefined> = {};
    for (const [name, value] of Object.entries(request.headers))
      headers[name.toLowerCase()] = Array.isArray(value) ? value[0] : value;
    return this.checkout.callback(provider, {
      headers,
      rawBody: request.rawBody,
      ip: request.ip,
    });
  }
}
