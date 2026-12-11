ALTER TABLE "Pack" ADD CONSTRAINT "Pack_valid_stock" CHECK (quantity > 0 AND remaining >= 0 AND remaining <= quantity);
ALTER TABLE "Intake" ADD CONSTRAINT "Intake_valid_quantity" CHECK (quantity > 0 AND untracked >= 0 AND untracked <= quantity);
ALTER TABLE "Allocation" ADD CONSTRAINT "Allocation_positive" CHECK (quantity > 0);
ALTER TABLE "Attack" ADD CONSTRAINT "Attack_valid_intensity" CHECK (intensity BETWEEN 1 AND 10);
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_valid_interval" CHECK ("intervalDays" IN (1, 2) AND quantity > 0);
