import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from 'crypto';

@Injectable()
export class CryptoService {
  private readonly key: Buffer;

  constructor(config: ConfigService) {
    const hex = config.get<string>('ENCRYPTION_KEY', '');
    if (!/^[0-9a-f]{64}$/i.test(hex)) {
      throw new Error('ENCRYPTION_KEY debe ser una clave hexadecimal de 64 caracteres');
    }
    this.key = Buffer.from(hex, 'hex');
  }

  encrypt(value: string): Buffer {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
  }

  decrypt(payload: Buffer): string {
    const iv = payload.subarray(0, 12);
    const tag = payload.subarray(12, 28);
    const encrypted = payload.subarray(28);
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  }

  blindIndex(value: string): Buffer {
    return createHmac('sha256', this.key).update(value.trim().toUpperCase()).digest();
  }

  maskDocument(value: string): string {
    const clean = value.replace(/[^A-Za-z0-9]/g, '');
    if (clean.length <= 4) {
      return '***';
    }
    return `${clean.slice(0, 1)}-***${clean.slice(-3)}`;
  }
}
