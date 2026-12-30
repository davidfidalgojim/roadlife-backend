import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolve } from 'node:path';
import nodemailer from 'nodemailer';

function escape(value: string) {
  return value.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char] ?? char));
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport?: ReturnType<typeof nodemailer.createTransport>;
  private readonly from?: string;
  private readonly publicUrl: URL;

  constructor(config: ConfigService) {
    const production = config.get('NODE_ENV') === 'production';
    this.publicUrl = new URL(config.get<string>('PUBLIC_API_URL') || 'http://localhost:3000');
    if (!['http:', 'https:'].includes(this.publicUrl.protocol) ||
        (production && this.publicUrl.protocol !== 'https:') ||
        this.publicUrl.username || this.publicUrl.password || this.publicUrl.search || this.publicUrl.hash) {
      throw new Error('PUBLIC_API_URL must be the public API origin and use HTTPS in production.');
    }

    const host = config.get<string>('MAIL_HOST')?.trim();
    const port = Number(config.get<string>('MAIL_PORT') || '587');
    const user = config.get<string>('MAIL_USER');
    const pass = config.get<string>('MAIL_PASSWORD');
    this.from = config.get<string>('MAIL_FROM')?.trim();
    const configured = host && this.from && Boolean(user) === Boolean(pass) &&
      Number.isInteger(port) && port > 0 && port <= 65535;
    if (production && (!configured || !user)) {
      throw new Error('Configure MAIL_HOST, MAIL_PORT, MAIL_USER, MAIL_PASSWORD and MAIL_FROM for production.');
    }
    if (!configured) return;

    const secure = port === 465 || config.get('MAIL_SECURE') === 'true';
    const ca = config.get<string>('MAIL_TLS_CA_PEM')?.trim().replace(/\\n/g, '\n');
    this.transport = nodemailer.createTransport({
      host, port, secure,
      requireTLS: !secure && (production || config.get('MAIL_REQUIRE_TLS') !== 'false'),
      auth: user ? { user, pass } : undefined,
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 8_000,
      tls: { rejectUnauthorized: true, ca: ca || undefined },
    });
  }

  requireConfiguration() {
    if (!this.transport) {
      throw new ServiceUnavailableException({ code: 'MAIL_UNAVAILABLE' });
    }
  }

  verification(email: string, username: string, token: string, minutes: number) {
    const link = new URL('/auth/verify-email', this.publicUrl);
    link.searchParams.set('token', token);
    return this.send(email, username, 'Verifica tu correo',
      'Confirma tu cuenta para empezar a usar RoadLife.', link, 'Verificar correo',
      `El enlace caduca en ${minutes} minutos.`);
  }

  welcome(email: string, username: string) {
    return this.send(email, username, 'Bienvenido a RoadLife',
      'Tu correo ya está verificado. Abre RoadLife e inicia sesión.');
  }

  private async send(
    email: string, username: string, subject: string, message: string,
    link?: URL, label?: string, note?: string,
  ): Promise<boolean> {
    if (!this.transport) return false;
    try {
      const href = link?.href;
      const button = href ? `<p><a style="display:inline-block;background:#42E8AA;color:#111416;padding:14px 20px;border-radius:8px;font-weight:bold" href="${escape(href)}">${escape(label ?? '')}</a></p><p style="overflow-wrap:anywhere">${escape(href)}</p>` : '';
      await this.transport.sendMail({
        from: this.from,
        to: email,
        subject,
        text: [`Hola, ${username}.`, message, href, note, 'Life happens on the road.'].filter(Boolean).join('\n\n'),
        html: `<!doctype html><html lang="es"><meta charset="utf-8"><body style="margin:0;background:#111416;color:#F3F4F4;font-family:Arial,sans-serif"><div style="max-width:560px;margin:auto;padding:24px"><img width="112" src="cid:roadlife-logo" alt="RoadLife"><h1>${escape(subject)}</h1><p>Hola, ${escape(username)}.</p><p>${escape(message)}</p>${button}<p style="color:#A1A7AA">${escape(note ?? '')}</p><p>Life happens on the road.</p></div></body></html>`,
        attachments: [{ filename: 'roadlife.png', path: resolve('assets/roadlife-logo.png'), cid: 'roadlife-logo' }],
      });
      return true;
    } catch (error) {
      const code = error instanceof Error && 'code' in error ? String(error.code) : '';
      this.logger.warn(`Falló el envío SMTP (${/^[A-Z0-9_]{1,30}$/.test(code) ? code : 'SMTP_ERROR'}).`);
      return false;
    }
  }
}
