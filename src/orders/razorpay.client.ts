import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { PaymentGatewayClient, PaymentGatewayOrder } from './interfaces/payment-gateway.interface';

@Injectable()
export class RazorpayClient implements PaymentGatewayClient {
  constructor(private readonly config: ConfigService) {}

  private get keyId(): string {
    const key = this.config.get<string>('RAZORPAY_KEY_ID');
    if (!key) throw new Error('RAZORPAY_KEY_ID is not configured');
    return key;
  }

  private get keySecret(): string {
    const secret = this.config.get<string>('RAZORPAY_KEY_SECRET');
    if (!secret) throw new Error('RAZORPAY_KEY_SECRET is not configured');
    return secret;
  }

  private get webhookSecret(): string {
    const secret = this.config.get<string>('RAZORPAY_WEBHOOK_SECRET');
    if (!secret) throw new Error('RAZORPAY_WEBHOOK_SECRET is not configured');
    return secret;
  }

  async createOrder(amountInRupees: number, receipt: string): Promise<PaymentGatewayOrder> {
    const auth = Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64');

    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({
        amount: Math.round(amountInRupees * 100), // Razorpay expects paise
        currency: 'INR',
        receipt,
      }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body?.error?.description || 'Failed to create Razorpay order');
    }

    return res.json();
  }

  getPublicKeyId(): string {
    return this.keyId;
  }

  /** Verifies the signature Razorpay's checkout returns after a successful payment. */
  verifySignature(razorpayOrderId: string, razorpayPaymentId: string, signature: string): boolean {
    const expected = createHmac('sha256', this.keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');
    return this.safeEqual(expected, signature);
  }

  /** Razorpay signs the exact bytes of the webhook body with the webhook secret. */
  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    const expected = createHmac('sha256', this.webhookSecret).update(rawBody).digest('hex');
    return this.safeEqual(expected, signature);
  }

  // Constant-time comparison, so response timing can't be used to guess a signature.
  private safeEqual(a: string, b: string): boolean {
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    return left.length === right.length && timingSafeEqual(left, right);
  }
}
