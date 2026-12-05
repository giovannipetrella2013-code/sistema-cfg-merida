import 'reflect-metadata';
import { randomUUID } from 'crypto';
import * as express from 'express';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { construirCsp } from './config/csp';
import { origenesPermitidos } from './config/env.validation';
import { RequestConContexto } from './common/request-context';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  const origenes = origenesPermitidos(process.env.CORS_ORIGIN);

  app.use((req: RequestConContexto & Record<string, unknown>, res, next) => {
    const requestId = randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    next();
  });
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: false, limit: '256kb' }));

  const instancia = app.getHttpAdapter().getInstance();
  const confianza = process.env.TRUST_PROXY ?? 'false';
  instancia.set(
    'trust proxy',
    confianza === 'true' ? true : confianza === 'false' ? false : Number(confianza),
  );

  app.setGlobalPrefix('api/v1');
  app.use(
    helmet({
      contentSecurityPolicy: { directives: construirCsp(origenes) },
      referrerPolicy: { policy: 'no-referrer' },
      hsts:
        process.env.NODE_ENV === 'production'
          ? { maxAge: 31536000, includeSubDomains: true, preload: true }
          : false,
      frameguard: { action: 'deny' },
      crossOriginResourcePolicy: { policy: 'same-origin' },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.enableCors({
    origin: origenes,
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.enableShutdownHooks();

  const puerto = Number(process.env.PORT ?? 3000);
  await app.listen(puerto, '0.0.0.0');
}

void bootstrap();
