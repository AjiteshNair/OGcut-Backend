import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { OrderPaymentsService } from './order-payments.service';
import { PAYMENT_GATEWAY } from './interfaces/payment-gateway.interface';
import type { PaymentGatewayClient } from './interfaces/payment-gateway.interface';
import type { RazorpayWebhookEvent } from './interfaces/razorpay-webhook.interface';

@Injectable()
export class RazorpayWebhookService {
  private readonly logger = new Logger(RazorpayWebhookService.name);

  constructor(
    @Inject(PAYMENT_GATEWAY) private readonly paymentGateway: PaymentGatewayClient,
    private readonly orderPayments: OrderPaymentsService,
  ) {}

  async handle(rawBody: Buffer | undefined, signature: string | undefined) {
    if (!rawBody || !signature) {
      throw new BadRequestException('Missing webhook body or signature');
    }

    let isValid: boolean;
    try {
      isValid = this.paymentGateway.verifyWebhookSignature(rawBody, signature);
    } catch (error) {
      // Only happens when RAZORPAY_WEBHOOK_SECRET isn't set. A non-2xx makes
      // Razorpay retry, so events aren't lost while this is being configured.
      this.logger.error(`Cannot verify webhook: ${(error as Error).message}`);
      throw new ServiceUnavailableException('Webhook is not configured');
    }

    if (!isValid) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    let event: RazorpayWebhookEvent;
    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new BadRequestException('Malformed webhook body');
    }

    const payment = event.payload?.payment?.entity;
    if (!payment?.id || !payment.order_id) {
      return { received: true, ignored: true };
    }

    switch (event.event) {
      case 'payment.captured':
      case 'order.paid':
        await this.orderPayments.markPaidFromGateway({
          gatewayOrderId: payment.order_id,
          gatewayPaymentId: payment.id,
          amountInPaise: payment.amount,
        });
        break;
      case 'payment.failed':
        await this.orderPayments.markPaymentFailed(payment.order_id);
        break;
      default:
        return { received: true, ignored: true };
    }

    return { received: true };
  }
}
