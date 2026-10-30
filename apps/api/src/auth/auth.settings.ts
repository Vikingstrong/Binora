import { Injectable, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class AuthSettings {
  readonly origin: string;
  readonly secure: boolean;
  readonly cookieName: string;
  readonly ttlMs = 7 * 24 * 60 * 60 * 1000;
  readonly idleMs = 24 * 60 * 60 * 1000;
  constructor(@Inject(ConfigService) config: ConfigService) {
    this.secure = config.get<string>('NODE_ENV') === 'production';
    const configured = config.get<string>('WEB_ORIGIN');
    if (this.secure && !configured)
      throw new Error('WEB_ORIGIN is required in production');
    const url = new URL(configured ?? 'http://localhost:3000');
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash ||
      (this.secure && url.protocol !== 'https:')
    )
      throw new Error(
        'WEB_ORIGIN must be an exact web origin (HTTPS in production)',
      );
    this.origin = url.origin;
    this.cookieName = this.secure ? '__Host-binora_session' : 'binora_session';
  }
  get cookieOptions() {
    return {
      httpOnly: true,
      secure: this.secure,
      sameSite: 'lax' as const,
      path: '/',
    };
  }
}
