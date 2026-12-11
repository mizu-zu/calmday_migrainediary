import 'reflect-metadata';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
config({ path: resolve(process.cwd(), '.env') });
config({ path: resolve(__dirname, '../../../.env') });
import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { DatabaseModule } from './common/database';
import { AccountModule } from './account/account';
import { DiaryModule } from './diary/diary';
import { PharmacyModule } from './pharmacy/pharmacy';
import { SchedulesModule } from './schedules/schedules';
import { NotificationsModule } from './notifications/notifications';
import { AnalyticsModule } from './analytics/analytics';
import { PrescriptionsModule } from './prescriptions/prescriptions';
import { SafeExceptionFilter } from './common/errors';
@Controller('health')
class HealthController {
  @Get() health() {
    return { ok: true };
  }
}
@Module({
  imports: [
    DatabaseModule,
    AccountModule,
    DiaryModule,
    PharmacyModule,
    SchedulesModule,
    NotificationsModule,
    AnalyticsModule,
    PrescriptionsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn'],
  });
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.enableShutdownHooks();
  app.useGlobalFilters(new SafeExceptionFilter());
  app.use((_req: any, res: any, next: any) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  const staticPath = resolve(__dirname, '../../../web/dist');
  if (existsSync(staticPath)) {
    app.useStaticAssets(staticPath);
    app
      .getHttpAdapter()
      .getInstance()
      .get(/^(?!\/api(?:\/|$)).*/, (_req: any, res: any) =>
        res.sendFile(resolve(staticPath, 'index.html')),
      );
  }
  await app.listen(Number(process.env.PORT ?? 3001), '0.0.0.0');
  console.log(`API: http://localhost:${process.env.PORT ?? 3001}`);
}
if (require.main === module) void bootstrap();
