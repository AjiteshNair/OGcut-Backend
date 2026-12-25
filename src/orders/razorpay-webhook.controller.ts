import { Controller, Headers, HttpCode, Post, Req } from '@nestjs/common';
import { RazorpayWebhookService } from './razorpay-webhook.service';
import type { RequestWithRawBody } from './interfaces/request-with-raw-body';

/**
 * Public on purpose (Razorpay's servers call it, with no user token) — the
 * request is authenticated by verifying its signature instead.
 */
@Controller('payments/razorpay')
export class RazorpayWebhookController {
  constructor(private readonly webhookService: RazorpayWebhookService) {}

  @Post('webhook')
  @HttpCode(200)
  handle(@Req() req: RequestWithRawBody, @Headers('x-razorpay-signature') signature?: string) {
    return this.webhookService.handle(req.rawBody, signature);
  }
}
