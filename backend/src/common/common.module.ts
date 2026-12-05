import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { CryptoService } from './crypto.service';
import { ScopeService } from './scope.service';
import { ErroresGlobalesFilter } from './errores.filter';
import { RequestIdInterceptor } from './request-context';
import { RateLimitService } from './rate-limit.service';

@Global()
@Module({
  providers: [
    ScopeService,
    CryptoService,
    RateLimitService,
    { provide: APP_FILTER, useClass: ErroresGlobalesFilter },
    { provide: APP_INTERCEPTOR, useClass: RequestIdInterceptor },
  ],
  exports: [ScopeService, CryptoService, RateLimitService],
})
export class CommonModule {}
