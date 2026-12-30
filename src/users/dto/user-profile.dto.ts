import type { User } from '../entities/user.entity.js';
export function toUserProfile(user: User) {
  const {id,username,email,displayName,bio,createdAt,updatedAt} = user;
  return {id,username,email,displayName,bio,createdAt,updatedAt,emailVerified:!!user.emailVerifiedAt,
    avatarUrl:user.avatarKey ? '/users/me/avatar?v='+user.avatarKey : user.avatarUrl};
}
export type UserProfile = ReturnType<typeof toUserProfile>;
