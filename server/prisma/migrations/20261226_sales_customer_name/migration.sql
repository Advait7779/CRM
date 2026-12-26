ALTER TABLE "SalesRecords" ADD COLUMN "customerName" VARCHAR(255);

UPDATE "SalesRecords" AS sale
SET "customerName" = customer."name"
FROM "Customers" AS customer
WHERE sale."customerId" = customer."id";

ALTER TABLE "SalesRecords"
  ALTER COLUMN "customerName" SET NOT NULL,
  ALTER COLUMN "customerId" DROP NOT NULL;
