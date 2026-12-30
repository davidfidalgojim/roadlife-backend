import { NotFoundException } from '@nestjs/common';
import { ImageStorage, type UploadedImage } from '../storage/image-storage.js';
import { toUserProfile } from './dto/user-profile.dto.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { User } from './entities/user.entity.js';

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>, private readonly storage: ImageStorage) {}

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
  async updateProfile(id:string, dto:UpdateProfileDto) {
    if (Object.keys(dto).length) await this.users.update({id},dto);
    return toUserProfile(await this.users.findOneByOrFail({id}));
  }

  async setAvatar(id:string, file: UploadedImage | null | undefined) {
    const stored = file === null ? null : await this.storage.store(file);
    try {
      const {old,user} = await this.users.manager.transaction(async manager => {
        const user = await manager.findOneOrFail(User,{where:{id},lock:{mode:'pessimistic_write'}});
        const old = user.avatarKey;
        user.avatarKey = stored?.key ?? null;
        user.avatarUrl = null;
        return {old,user:await manager.save(User,user)};
      });
      await this.storage.remove(old);
      return toUserProfile(user);
    } catch (error) {
      await this.storage.remove(stored?.key);
      throw error;
    }
  }

  async avatarContent(id:string) {
    const user = await this.findById(id);
    if (!user?.avatarKey) throw new NotFoundException();
    return this.storage.read(user.avatarKey);
  }
}
