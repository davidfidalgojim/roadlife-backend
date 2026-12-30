import { Transform } from 'class-transformer';
import { IsEmail, MaxLength } from 'class-validator';
import { EmailVerificationService } from './email-verification.service.js';
import { Body, Controller, Get, Query, Header, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { RegisterDto } from './dto/register.dto.js';

class ResendVerificationDto {
  @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail() @MaxLength(254) email!: string;
}
@UseGuards(ThrottlerGuard)
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService, private readonly verification:EmailVerificationService) {}

  @Post('register')
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Body() dto: RefreshTokenDto) {
    return this.authService.logout(dto.refreshToken);
  }
  @Get('verify-email')
  @Header('Cache-Control','no-store')
  @Header('Referrer-Policy','no-referrer')
  @Header('Content-Type','text/html; charset=utf-8')
  async verify(@Query('token') token:unknown) {
    await this.verification.verify(token);
    return '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RoadLife · Correo verificado</title><body style="background:#111416;color:#F3F4F4;font-family:system-ui;padding:24px"><h1>Correo verificado</h1><p>Ya puedes volver a RoadLife e iniciar sesión.</p></body></html>';
  }

  @Post('resend-verification')
  @HttpCode(202)
  @Throttle({default:{ttl:60_000,limit:5}})
  async resend(@Body() dto:ResendVerificationDto) {
    this.verification.requireMail();
    void this.verification.issue(dto.email).catch(() => undefined);
    return {code:'VERIFICATION_REQUESTED'};
  }
}
