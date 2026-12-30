import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { isUUID } from 'class-validator';
import { jwtSecret, tokenAudience, tokenIssuer } from '../../config/auth.config.js';
import { toUserProfile } from '../../users/dto/user-profile.dto.js';
import { RefreshToken } from '../entities/refresh-token.entity.js';

interface JwtPayload {
  sub: string;
  sid: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    @InjectRepository(RefreshToken) private readonly sessions: Repository<RefreshToken>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: jwtSecret(config),
      algorithms: ['HS256'],
      issuer: tokenIssuer,
      audience: tokenAudience,
    });
  }

  async validate(payload: JwtPayload) {
    if (!isUUID(payload.sub) || !isUUID(payload.sid)) {
      throw new UnauthorizedException();
    }
    const session = await this.sessions.findOne({
      where: { id: payload.sid, userId: payload.sub, revokedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      relations: { user: true },
    });
    if (!session?.user?.isActive || !session.user.emailVerifiedAt) {
      throw new UnauthorizedException();
    }
    return toUserProfile(session.user);
  }
}
