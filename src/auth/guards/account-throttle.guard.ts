import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

@Injectable()
export class AccountThrottleGuard extends ThrottlerGuard {
  protected async getTracker(request: { user?: { id?: string }; ip?: string }): Promise<string> {
    return request.user?.id ?? request.ip ?? 'unknown';
  }
}
