import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRazorpayOrderDto } from './dto/create-razorpay-order.dto';
import { VerifyPaymentDto } from './dto/verify-payment.dto';
import { PAYMENT_GATEWAY } from './interfaces/payment-gateway.interface';
import type { PaymentGatewayClient } from './interfaces/payment-gateway.interface';

@Injectable()
export class OrderPaymentsService {
  private readonly logger = new Logger(OrderPaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_GATEWAY) private readonly paymentGateway: PaymentGatewayClient,
  ) {}

  /**
   * Creates a payment-gateway order for an existing, unpaid order and stores
   * its id against the order. The frontend uses the returned id to open the
   * gateway's checkout modal.
   */
  async createRazorpayOrder(userId: number, dto: CreateRazorpayOrderDto) {
    const order = await this.prisma.order.findFirst({
      where: { id: dto.orderId, uid: userId },
    });

    if (!order) {
      throw new NotFoundException('Order not found or access denied');
    }

    if (order.paymentStatus === 'PAID') {
      throw new BadRequestException('This order has already been paid for');
    }

    const gatewayOrder = await this.paymentGateway.createOrder(
      Number(order.totalAmount),
      order.orderCode,
    );

    await this.prisma.order.update({
      where: { id: order.id },
      data: { razorpayOrderId: gatewayOrder.id },
    });

    return {
      success: true,
      data: {
        razorpayOrderId: gatewayOrder.id,
        amount: gatewayOrder.amount,
        currency: gatewayOrder.currency,
        keyId: this.paymentGateway.getPublicKeyId(),
      },
    };
  }

  /**
   * Verifies the signature the gateway's checkout returns after a
   * successful payment, then marks the order as paid. This is the step
   * that actually confirms payment happened — the checkout modal
   * succeeding client-side is not itself trustworthy without this check.
   */
  async verifyPayment(userId: number, dto: VerifyPaymentDto) {
    const order = await this.prisma.order.findFirst({
      where: { id: dto.orderId, uid: userId },
    });

    if (!order) {
      throw new NotFoundException('Order not found or access denied');
    }

    if (order.razorpayOrderId !== dto.razorpayOrderId) {
      throw new BadRequestException('Razorpay order id does not match this order');
    }

    const isValid = this.paymentGateway.verifySignature(
      dto.razorpayOrderId,
      dto.razorpayPaymentId,
      dto.razorpaySignature,
    );

    if (!isValid) {
      await this.prisma.order.update({
        where: { id: order.id },
        data: { paymentStatus: 'FAILED' },
      });
      throw new BadRequestException('Payment signature verification failed');
    }

    await this.markOrderPaid(order.id, dto.razorpayPaymentId);

    return { success: true, message: 'Payment verified successfully' };
  }

  /**
   * Called by the gateway webhook when a payment is captured — this is what
   * saves an order when the customer pays but never makes it back to the
   * site (closed tab, lost signal), so verifyPayment is never called.
   */
  async markPaidFromGateway(params: { gatewayOrderId: string; gatewayPaymentId: string; amountInPaise?: number }) {
    const order = await this.prisma.order.findFirst({ where: { razorpayOrderId: params.gatewayOrderId } });

    if (!order) {
      this.logger.warn(
        `Webhook for unknown gateway order ${params.gatewayOrderId} (payment ${params.gatewayPaymentId}) — reconcile manually`,
      );
      return;
    }

    const expectedPaise = Math.round(Number(order.totalAmount) * 100);
    if (params.amountInPaise !== undefined && params.amountInPaise !== expectedPaise) {
      this.logger.error(
        `Amount mismatch on ${order.orderCode}: gateway captured ${params.amountInPaise} paise, order total is ${expectedPaise} — not marking paid`,
      );
      return;
    }

    if (await this.markOrderPaid(order.id, params.gatewayPaymentId)) {
      this.logger.log(`Order ${order.orderCode} marked paid via webhook`);
    }
  }

  /** A failed attempt only downgrades orders that haven't been paid — it can never undo a successful payment. */
  async markPaymentFailed(gatewayOrderId: string) {
    await this.prisma.order.updateMany({
      where: {
        razorpayOrderId: gatewayOrderId,
        OR: [{ paymentStatus: null }, { paymentStatus: 'UNPAID' }],
      },
      data: { paymentStatus: 'FAILED' },
    });
  }

  /**
   * Marks an order paid exactly once, however many times (and from however
   * many places) it's called: the update only matches while the order isn't
   * already paid, so the checkout callback and the webhook can race safely.
   * Returns true only for the call that actually flipped it.
   */
  private async markOrderPaid(orderId: number, gatewayPaymentId: string): Promise<boolean> {
    const claimed = await this.prisma.order.updateMany({
      where: { id: orderId, OR: [{ paymentStatus: null }, { paymentStatus: { not: 'PAID' } }] },
      data: { paymentStatus: 'PAID', razorpayPaymentId: gatewayPaymentId },
    });

    if (claimed.count === 0) return false;

    // Only a brand-new order moves to processing — never drag back one an admin has already advanced or cancelled.
    await this.prisma.order.updateMany({
      where: { id: orderId, status: 'PENDING' },
      data: { status: 'PROCESSING' },
    });
    return true;
  }
}
