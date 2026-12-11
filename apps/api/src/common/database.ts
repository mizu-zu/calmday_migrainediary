import {
  Global,
  Injectable,
  Module,
  OnModuleDestroy,
  OnModuleInit,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

export type Tx = Prisma.TransactionClient;
@Injectable()
export class Database extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }
  async forUser<T>(userId: string, action: (tx: Tx) => Promise<T>): Promise<T> {
    return this.$transaction(
      async (tx) => {
        // Serialize all mutations for an account across API processes, including workers.
        const rows = await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
        if (!(rows as unknown[]).length) throw new NotFoundException('Аккаунт не найден');
        return action(tx);
      },
      { maxWait: 10000, timeout: 20000 },
    );
  }
}
export async function ownedMedication(tx: Tx, userId: string, id: string) {
  const item = await tx.medication.findFirst({ where: { id, userId } });
  if (!item) throw new NotFoundException('Препарат не найден');
  return item;
}
@Global()
@Module({ providers: [Database], exports: [Database] })
export class DatabaseModule {}
