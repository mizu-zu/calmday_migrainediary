import {
  Body,
  Controller,
  Delete,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { UserRequest } from '../account/account';
import { Database } from '../common/database';
import { attackSchema, intakeSchema, parse } from '../common/validation';
import { PharmacyModule } from '../pharmacy/pharmacy';
import { StockService } from '../pharmacy/stock';
@Injectable()
export class DiaryService {
  constructor(
    @Inject(Database) private db: Database,
    @Inject(StockService) private stock: StockService,
  ) {}
  save(userId: string, body: unknown, id?: string) {
    const { intakes, ...data } = parse(attackSchema, body);
    return this.db.forUser(userId, async (tx) => {
      const old = id
        ? await tx.attack.findFirst({
            where: { id, userId },
            include: { intakes: { include: { occurrence: true } } },
          })
        : null;
      if (id && !old) throw new NotFoundException('Приступ не найден');
      // Match the exact intake row, so two doses of the same drug cannot exchange links.
      const links =
        old?.intakes
          .filter((i) => i.occurrence)
          .map((i) => ({
            intakeId: i.id,
            medicationId: i.medicationId,
            occurrenceId: i.occurrence!.id,
          })) ?? [];
      for (const i of old?.intakes ?? []) await this.stock.remove(tx, userId, i.id);
      const attack = id
        ? await tx.attack.update({
            where: { id },
            data: { ...data, startedAt: new Date(data.startedAt) },
          })
        : await tx.attack.create({
            data: { ...data, startedAt: new Date(data.startedAt), userId },
          });
      for (const i of intakes) {
        if (i.sourceId && !old?.intakes.some((row) => row.id === i.sourceId))
          throw new NotFoundException('Исходный приём не найден в этом приступе');
        const intake = await this.stock.take(
          tx,
          userId,
          { medicationId: i.medicationId, takenAt: i.takenAt, quantity: i.quantity },
          attack.id,
        );
        const at = links.findIndex(
          (l) => l.intakeId === i.sourceId && l.medicationId === i.medicationId,
        );
        if (at >= 0) {
          const [link] = links.splice(at, 1);
          await tx.occurrence.update({
            where: { id: link.occurrenceId },
            data: { intakeId: intake.id, status: 'taken' },
          });
        }
      }
      return tx.attack.findUnique({ where: { id: attack.id }, include: { intakes: true } });
    });
  }
  remove(userId: string, id: string) {
    return this.db.forUser(userId, async (tx) => {
      const attack = await tx.attack.findFirst({
        where: { id, userId },
        include: { intakes: true },
      });
      if (!attack) throw new NotFoundException('Приступ не найден');
      for (const i of attack.intakes) await this.stock.remove(tx, userId, i.id);
      return tx.attack.delete({ where: { id } });
    });
  }
  editIntake(userId: string, id: string, body?: unknown) {
    const data = body === undefined ? undefined : parse(intakeSchema, body);
    return this.db.forUser(userId, async (tx) => {
      const old = await tx.intake.findFirst({
        where: { id, medication: { userId } },
        include: { occurrence: true },
      });
      if (!old) throw new NotFoundException('Приём не найден');
      if (data && old.occurrence && old.medicationId !== data.medicationId)
        throw new NotFoundException('В связанном приёме нельзя менять препарат');
      await this.stock.remove(tx, userId, id);
      if (!data) return { ok: true };
      const item = await this.stock.take(tx, userId, data, old.attackId ?? undefined);
      if (old.occurrence)
        await tx.occurrence.update({
          where: { id: old.occurrence.id },
          data: { intakeId: item.id, status: 'taken' },
        });
      return item;
    });
  }
}
@Controller('diary')
class DiaryController {
  constructor(@Inject(DiaryService) private service: DiaryService) {}
  @Post() create(@Req() r: UserRequest, @Body() b: unknown) {
    return this.service.save(r.user.id, b);
  }
  @Patch(':id') update(@Req() r: UserRequest, @Param('id') id: string, @Body() b: unknown) {
    return this.service.save(r.user.id, b, id);
  }
  @Delete(':id') remove(@Req() r: UserRequest, @Param('id') id: string) {
    return this.service.remove(r.user.id, id);
  }
  @Patch('intakes/:id') editIntake(
    @Req() r: UserRequest,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.service.editIntake(r.user.id, id, b);
  }
  @Delete('intakes/:id') removeIntake(@Req() r: UserRequest, @Param('id') id: string) {
    return this.service.editIntake(r.user.id, id);
  }
}
@Module({
  imports: [PharmacyModule],
  controllers: [DiaryController],
  providers: [DiaryService],
  exports: [DiaryService],
})
export class DiaryModule {}
