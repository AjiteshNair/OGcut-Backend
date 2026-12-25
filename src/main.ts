import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // 1. Set global API prefix so routes resolve to /api/...
  app.setGlobalPrefix('api');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true, // <--- Essential for @Type conversion
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // 2. Increase payload size limit for base64 image strings
  app.use(
    json({
      limit: '50mb',
      // Razorpay signs the exact bytes it sends, so the webhook route needs
      // them untouched — re-serializing parsed JSON would change the bytes
      // and break verification. Kept for that route only.
      verify: (req: any, _res, buf: Buffer) => {
        if (req.originalUrl?.includes('/payments/razorpay/webhook')) {
          req.rawBody = buf;
        }
      },
    }),
  );
  app.use(urlencoded({ limit: '50mb', extended: true }));

  // 3. Enable CORS for the frontend origin(s)
  // Was hardcoded to localhost only, which would silently block every
  // request from a real deployed frontend — FRONTEND_URL (also used for
  // the OAuth redirect) is now included alongside the local dev origins.
  const allowedOrigins = ['http://localhost:3000', 'http://127.0.0.1:3000'];
  if (process.env.FRONTEND_URL) {
    allowedOrigins.push(process.env.FRONTEND_URL);
  }
  app.enableCors({
    origin: allowedOrigins,
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  // 4. Swagger UI setup (mounted at /docs to avoid route collisions with /api)
  const config = new DocumentBuilder()
    .setTitle('OGcut API')
    .setDescription('Auth & Core API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  await app.listen(process.env.PORT || 3001);
}
bootstrap();