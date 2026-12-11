import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Global,
  HttpException,
  Inject,
  Injectable,
  Module,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Request, Response } from 'express';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { Database } from '../common/database';
import { parse, zone } from '../common/validation';

export type UserRequest = Request & { user: { id: string; email: string; timezone: string } };
export function hashPassword(value: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(value, salt, 64).toString('hex')}`;
}
function verifyPassword(value: string, stored: string) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(Buffer.from(hash, 'hex'), scryptSync(value, salt, 64));
}
const tokenHash = (v: string) => createHash('sha256').update(v).digest('hex');
@Injectable()
export class RateLimit {
  private attempts = new Map<string, { count: number; until: number }>();
  check(key: string, limit: number, windowMs = 60000) {
    const now = Date.now();
    for (const [k, v] of this.attempts) if (v.until < now) this.attempts.delete(k);
    const entry = this.attempts.get(key) ?? { count: 0, until: now + windowMs };
    if (++entry.count > limit)
      throw new HttpException('Слишком много запросов. Повторите позже.', 429);
    this.attempts.set(key, entry);
  }
}
@Injectable()
class SessionGuard implements CanActivate {
  constructor(@Inject(Database) private db: Database) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<UserRequest>();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (req.headers['x-diary-request'] !== '1')
        throw new ForbiddenException('Отсутствует защитный заголовок');
      if (
        req.headers.origin &&
        req.headers.origin !== (process.env.WEB_ORIGIN ?? 'http://localhost:5173')
      )
        throw new ForbiddenException('Недопустимый источник запроса');
    }
    if (['/api/account/login', '/api/account/register', '/api/health'].includes(req.path))
      return true;
    const token = req.cookies?.session;
    const session =
      typeof token === 'string'
        ? await this.db.session.findUnique({
            where: { id: tokenHash(token) },
            include: { user: true },
          })
        : null;
    if (!session || session.expiresAt < new Date())
      throw new UnauthorizedException('Войдите в аккаунт');
    req.user = { id: session.user.id, email: session.user.email, timezone: session.user.timezone };
    return true;
  }
}
@Injectable()
class AccountService {
  constructor(@Inject(Database) private db: Database) {}
  async authenticate(input: unknown, register: boolean) {
    const data = parse(
      z.object({
        email: z
          .string()
          .email()
          .max(254)
          .transform((v) => v.toLowerCase()),
        password: z.string().min(10, 'Пароль: минимум 10 символов').max(128),
        timezone: zone.optional(),
      }),
      input,
    );
    let user = await this.db.user.findUnique({ where: { email: data.email } });
    if (register) {
      if (user) throw new HttpException('Этот email уже зарегистрирован', 409);
      try {
        user = await this.db.user.create({
          data: {
            email: data.email,
            password: hashPassword(data.password),
            timezone: data.timezone ?? 'Europe/Moscow',
          },
        });
      } catch {
        throw new HttpException('Не удалось зарегистрировать аккаунт', 409);
      }
    } else if (!user || !verifyPassword(data.password, user.password))
      throw new UnauthorizedException('Неверный email или пароль');
    if (!user) throw new UnauthorizedException();
    const token = randomBytes(32).toString('hex');
    await this.db.session.create({
      data: {
        id: tokenHash(token),
        userId: user.id,
        expiresAt: new Date(Date.now() + 30 * 86400000),
      },
    });
    return { token, user: { id: user.id, email: user.email, timezone: user.timezone } };
  }
  async logout(token: string) {
    if (token) await this.db.session.deleteMany({ where: { id: tokenHash(token) } });
  }
  async timezone(userId: string, input: unknown) {
    const { timezone } = parse(z.object({ timezone: zone }), input);
    return this.db.user.update({
      where: { id: userId },
      data: { timezone },
      select: { id: true, email: true, timezone: true },
    });
  }
}
@Controller('account')
class AccountController {
  constructor(
    @Inject(AccountService) private service: AccountService,
    @Inject(RateLimit) private rate: RateLimit,
  ) {}
  private async auth(body: unknown, req: Request, res: Response, register: boolean) {
    this.rate.check(`login:${req.ip}`, 10);
    const result = await this.service.authenticate(body, register);
    res.cookie('session', result.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.COOKIE_SECURE === 'true',
      maxAge: 30 * 86400000,
      path: '/',
    });
    return result.user;
  }
  @Post('register') register(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth(body, req, res, true);
  }
  @Post('login') login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth(body, req, res, false);
  }
  @Post('logout') async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.service.logout(req.cookies?.session);
    res.clearCookie('session', { path: '/' });
    return { ok: true };
  }
  @Get('me') me(@Req() req: UserRequest) {
    return req.user;
  }
  @Patch('me') update(@Req() req: UserRequest, @Body() body: unknown) {
    return this.service.timezone(req.user.id, body);
  }
}
@Global()
@Module({
  controllers: [AccountController],
  providers: [AccountService, RateLimit, { provide: APP_GUARD, useClass: SessionGuard }],
  exports: [RateLimit],
})
export class AccountModule {}
