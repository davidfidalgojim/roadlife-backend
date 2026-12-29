import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { UserProfile } from '../../users/dto/user-profile.dto.js';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<{ user: UserProfile }>().user,
);
