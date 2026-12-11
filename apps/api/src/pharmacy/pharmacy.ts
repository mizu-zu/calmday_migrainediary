import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Req,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { UserRequest } from '../account/account';
import { Database, ownedMedication } from '../common/database';
import { date, parse, tablets } from '../common/validation';
import { StockService } from './stock';
const medSchema = z.object({
  name: z.string().trim().min(1).max(100),
  category: z.enum(['triptan', 'other', 'unknown']),
});
const packSchema = z.object({ purchasedOn: date, quantity: tablets });
@Injectable()
export class PharmacyService {
  constructor(@Inject(Database) private db: Database) {}
  list(userId: string) {
    return this.db.medication.findMany({
      where: { userId },
      include: {
        packs: {
          orderBy: [{ purchasedOn: 'asc' }, { id: 'asc' }],
          include: { _count: { select: { allocations: true } } },
        },
      },
      orderBy: { name: 'asc' },
    });
  }
  save(userId: string, body: unknown, id?: string) {
    const data = parse(medSchema, body);
    return this.db.forUser(userId, async (tx) => {
      if (id) {
        await ownedMedication(tx, userId, id);
        return tx.medication.update({ where: { id }, data });
      }
      return tx.medication.create({ data: { ...data, userId } });
    });
  }
  addPack(userId: string, medicationId: string, body: unknown) {
    const data = parse(packSchema, body);
    return this.db.forUser(userId, async (tx) => {
      await ownedMedication(tx, userId, medicationId);
      return tx.pack.create({ data: { ...data, medicationId, remaining: data.quantity } });
    });
  }
  changePack(userId: string, id: string, body?: unknown) {
    const data = body === undefined ? undefined : parse(packSchema, body);
    return this.db.forUser(userId, async (tx) => {
      const p = await tx.pack.findFirst({
        where: { id, medication: { userId } },
        include: { _count: { select: { allocations: true } } },
      });
      if (!p) throw new NotFoundException('Пачка не найдена');
      if (p._count.allocations)
        throw new ConflictException(
          'У пачки есть списания. Сначала измените или удалите связанные приёмы.',
        );
      return data
        ? tx.pack.update({ where: { id }, data: { ...data, remaining: data.quantity } })
        : tx.pack.delete({ where: { id } });
    });
  }
}
@Controller('pharmacy')
class PharmacyController {
  constructor(@Inject(PharmacyService) private service: PharmacyService) {}
  @Get() list(@Req() r: UserRequest) {
    return this.service.list(r.user.id);
  }
  @Post() create(@Req() r: UserRequest, @Body() b: unknown) {
    return this.service.save(r.user.id, b);
  }
  @Patch(':id') edit(@Req() r: UserRequest, @Param('id') id: string, @Body() b: unknown) {
    return this.service.save(r.user.id, b, id);
  }
  @Post(':id/packs') pack(@Req() r: UserRequest, @Param('id') id: string, @Body() b: unknown) {
    return this.service.addPack(r.user.id, id, b);
  }
  @Patch('packs/:id') editPack(@Req() r: UserRequest, @Param('id') id: string, @Body() b: unknown) {
    return this.service.changePack(r.user.id, id, b);
  }
  @Delete('packs/:id') deletePack(@Req() r: UserRequest, @Param('id') id: string) {
    return this.service.changePack(r.user.id, id);
  }
}
@Module({
  controllers: [PharmacyController],
  providers: [PharmacyService, StockService],
  exports: [PharmacyService, StockService],
})
export class PharmacyModule {}
