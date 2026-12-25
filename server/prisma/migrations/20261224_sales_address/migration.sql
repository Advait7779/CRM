ALTER TABLE "SalesRecords" ADD COLUMN "address" TEXT;

UPDATE "SalesRecords" AS sale
SET "address" = NULLIF(BTRIM(customer."address"), '')
FROM "Customers" AS customer
WHERE sale."customerId" = customer."id"
  AND customer."address" IS NOT NULL;
