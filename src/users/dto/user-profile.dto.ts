import type { User } from '../entities/user.entity.js';

export type UserProfile = Pick<User, 'id' | 'username' | 'email' | 'avatarUrl' | 'createdAt' | 'updatedAt'>;

export function toUserProfile(user: User): UserProfile {
  const { id, username, email, avatarUrl, createdAt, updatedAt } = user;
  return { id, username, email, avatarUrl, createdAt, updatedAt };
}
