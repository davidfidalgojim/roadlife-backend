import type { ConfigService } from '@nestjs/config';

export const accessTokenSeconds = 15 * 60;
export const refreshTokenMilliseconds = 30 * 24 * 60 * 60 * 1000;
export const tokenIssuer = 'roadlife-api';
export const tokenAudience = 'roadlife-mobile';

export function jwtSecret(config: ConfigService): string {
  const secret = config.getOrThrow<string>('JWT_SECRET');
  if (!/^[a-fA-F0-9]{64,}$/.test(secret)) {
    throw new Error('JWT_SECRET must be generated from at least 32 random bytes in hex.');
  }
  return secret;
}
