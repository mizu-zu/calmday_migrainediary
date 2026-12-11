import { Injectable, NotFoundException } from '@nestjs/common';
import { ownedMedication, Tx } from '../common/database';

export function allocate(quantity: number, packs: { id: string; remaining: number }[]) {
  let missing = quantity;
  const allocations = packs.flatMap((p) => {
    const amount = Math.min(missing, p.remaining);
    missing -= amount;
    return amount ? [{ packId: p.id, quantity: amount }] : [];
  });
  return { allocations, untracked: missing };
}
@Injectable()
export class StockService {
  async take(
    tx: Tx,
    userId: string,
    data: { medicationId: string; takenAt: string; quantity: number },
    attackId?: string,
  ) {
    const medication = await ownedMedication(tx, userId, data.medicationId);
    const packs = await tx.pack.findMany({
      where: { medicationId: medication.id },
      orderBy: [{ purchasedOn: 'asc' }, { id: 'asc' }],
    });
    const plan = allocate(data.quantity, packs);
    const intake = await tx.intake.create({
      data: { ...data, takenAt: new Date(data.takenAt), attackId, untracked: plan.untracked },
    });
    const low: string[] = [];
    for (const a of plan.allocations) {
      const pack = await tx.pack.update({
        where: { id: a.packId },
        data: { remaining: { decrement: a.quantity } },
      });
      await tx.allocation.create({ data: { ...a, intakeId: intake.id } });
      if (pack.remaining <= 2 && !pack.lowNotified) {
        low.push(pack.id);
        await tx.pack.update({ where: { id: pack.id }, data: { lowNotified: true } });
      }
    }
    const total = await tx.pack.aggregate({
      where: { medicationId: medication.id },
      _sum: { remaining: true },
    });
    for (const packId of low)
      await tx.notification.upsert({
        where: { key: `low:${packId}` },
        update: {},
        create: {
          userId,
          key: `low:${packId}`,
          kind: 'stock',
          title: 'Препарат скоро закончится',
          message: `${medication.name}: в пачке осталось 2 таблетки или меньше. Общий остаток на момент уведомления: ${total._sum.remaining ?? 0} табл.`,
          targetId: medication.id,
        },
      });
    return intake;
  }
  async remove(tx: Tx, userId: string, id: string) {
    const intake = await tx.intake.findFirst({
      where: { id, medication: { userId } },
      include: { allocations: true, occurrence: { include: { schedule: true } } },
    });
    if (!intake) throw new NotFoundException('Приём не найден');
    for (const a of intake.allocations)
      await tx.pack.update({
        where: { id: a.packId },
        data: { remaining: { increment: a.quantity } },
      });
    await tx.occurrence.updateMany({
      where: { intakeId: id },
      data: {
        intakeId: null,
        status: intake.occurrence?.schedule.active ? 'planned' : 'cancelled',
      },
    });
    await tx.intake.delete({ where: { id } });
  }
}
