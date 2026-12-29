import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { User } from './entities/user.entity.js';

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  async create(username: string, email: string, passwordHash: string): Promise<User> {
    try {
      return await this.users.save(this.users.create({ username, email, passwordHash, avatarUrl: null }));
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const driverError = error.driverError as { code?: string; constraint?: string };
        if (driverError.code === '23505') {
          if (driverError.constraint === 'users_email_key') {
            throw new ConflictException({ code: 'USER_EMAIL_ALREADY_REGISTERED' });
          }
          if (driverError.constraint === 'users_username_key') {
            throw new ConflictException({ code: 'USER_USERNAME_ALREADY_REGISTERED' });
          }
        }
      }
      throw error;
    }
  }

  findById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }

  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.users.createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email })
      .getOne();
  }
}
