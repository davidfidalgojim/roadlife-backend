import { EmailVerificationService } from './email-verification.service.js';
import { createHash, randomBytes } from 'node:crypto';
import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { compare, hash } from 'bcrypt';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { accessTokenSeconds, refreshTokenMilliseconds } from '../config/auth.config.js';
import { toUserProfile } from '../users/dto/user-profile.dto.js';
import { UsersService } from '../users/users.service.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import { RefreshToken } from './entities/refresh-token.entity.js';

@Injectable()
export class AuthService {
  private readonly dummyHash = hash(randomBytes(32).toString('hex'), 12);

  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly verification: EmailVerificationService,
    @InjectRepository(RefreshToken) private readonly sessions: Repository<RefreshToken>,
  ) {}

  async register(dto: RegisterDto) {
    this.checkPasswordSize(dto.password);
    this.verification.requireMail();
    const user = await this.users.create(dto.username, dto.email, await hash(dto.password, 12));
    const verificationEmailSent = await this.verification.issue(user.email);
    return { code: 'USER_REGISTERED', data: { ...toUserProfile(user), verificationEmailSent } };
  }

  async login(dto: LoginDto) {
    this.checkPasswordSize(dto.password);
    const user = await this.users.findByEmailWithPassword(dto.email);
    const matchesPassword = await compare(dto.password, user?.passwordHash ?? await this.dummyHash);
    if (!matchesPassword || !user?.isActive) {
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS' });
    }
    if (!user.emailVerifiedAt) throw new UnauthorizedException({code:'EMAIL_NOT_VERIFIED'});
    const token = randomBytes(64).toString('hex');
    const session = await this.sessions.save(this.sessions.create({
      userId: user.id,
      tokenHash: this.hashToken(token),
      expiresAt: new Date(Date.now() + refreshTokenMilliseconds),
      revokedAt: null,
    }));
    return this.buildAuthResponse(session, token, 'LOGIN_SUCCESS');
  }

  async refresh(refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);
    const now = new Date();
    const session = await this.sessions.findOne({
      where: { tokenHash, revokedAt: IsNull(), expiresAt: MoreThan(now) },
      relations: { user: true },
    });
    if (!session?.user?.isActive || !session.user.emailVerifiedAt) {
      throw new UnauthorizedException({ code: 'INVALID_SESSION' });
    }
    const next = randomBytes(64).toString('hex');
    const updated = await this.sessions.update(
      { id: session.id, tokenHash, revokedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      { tokenHash: this.hashToken(next) },
    );
    if (updated.affected !== 1) {
      throw new UnauthorizedException({ code: 'INVALID_SESSION' });
    }
    return this.buildAuthResponse(session, next, 'SESSION_REFRESHED');
  }

  async logout(refreshToken: string): Promise<void> {
    await this.sessions.update(
      { tokenHash: this.hashToken(refreshToken), revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private buildAuthResponse(session: RefreshToken, refreshToken: string, code: string) {
    const accessToken = this.jwt.sign({ sub: session.userId, sid: session.id });
    return { code, data: { accessToken, refreshToken, expiresIn: accessTokenSeconds } };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private checkPasswordSize(password: string): void {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException({ code: 'PASSWORD_TOO_LONG' });
    }
  }
}
