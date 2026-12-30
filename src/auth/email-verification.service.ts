import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { MailService } from '../mail/mail.service.js';
import { User } from '../users/entities/user.entity.js';

@Injectable()
export class EmailVerificationService {
  constructor(@InjectDataSource() private readonly database:DataSource, private readonly mail:MailService) {}

  requireMail() {
    this.mail.requireConfiguration();
  }

  async issue(email: string): Promise<boolean> {
    const minutes = Number(process.env.EMAIL_VERIFICATION_EXPIRATION_MINUTES ?? 60);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440) throw new ServiceUnavailableException();
    const token = randomBytes(32).toString('hex');
    const user = await this.database.transaction(async manager => {
      const current = await manager.findOne(User,{where:{email},lock:{mode:'pessimistic_write'}});
      if (!current?.isActive || current.emailVerifiedAt) return null;
      const rows = await manager.query(
        `INSERT INTO email_verifications(user_id,token_hash,expires_at,issued_at) VALUES($1,$2,now()+$3::int*interval '1 minute',now())
         ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at,issued_at=excluded.issued_at
         WHERE email_verifications.issued_at <= now()-interval '60 seconds' RETURNING user_id`,
        [current.id,this.hash(token),minutes],
      ) as unknown[];
      return rows.length ? current : null;
    });
    if (!user) return false;
    if (await this.mail.verification(user.email, user.username, token, minutes)) return true;
    await this.database.query(
      'DELETE FROM email_verifications WHERE user_id=$1 AND token_hash=$2',
      [user.id, this.hash(token)],
    );
    return false;
  }

  async verify(token: unknown) {
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) throw new BadRequestException('Enlace inválido o caducado.');
    const hash = this.hash(token);
    const user = await this.database.transaction(async manager => {
      const matches = await manager.query('SELECT user_id FROM email_verifications WHERE token_hash=$1 AND expires_at>now()',[hash]) as {user_id:string}[];
      const id = matches[0]?.user_id;
      if (!id) throw new BadRequestException('Enlace inválido o caducado.');
      const current = await manager.findOne(User,{where:{id},lock:{mode:'pessimistic_write'}});
      const rows = await manager.query('WITH consumed AS (DELETE FROM email_verifications WHERE user_id=$1 AND token_hash=$2 AND expires_at>now() RETURNING user_id) SELECT user_id FROM consumed',[id,hash]) as {user_id:string}[];
      if (!current?.isActive || current.emailVerifiedAt || rows.length !== 1) throw new BadRequestException('Enlace inválido o caducado.');
      await manager.update(User,{id},{emailVerifiedAt:new Date()});
      return current;
    });
    void this.mail.welcome(user.email,user.username);
  }

  private hash(token:string) {
    return createHash('sha256').update(token).digest('hex');
  }
}
