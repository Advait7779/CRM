ALTER TABLE "Installations"
  ADD COLUMN "serviceType" VARCHAR(100),
  ADD COLUMN "material" TEXT;

CREATE TABLE "SalesRecords" (
  "id" SERIAL PRIMARY KEY,
  "leadId" INTEGER,
  "customerId" INTEGER NOT NULL REFERENCES "Customers"("id") ON DELETE RESTRICT,
  "salespersonId" INTEGER NOT NULL REFERENCES "Users"("id") ON DELETE RESTRICT,
  "deviceName" VARCHAR(255) NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "paymentAmount" DECIMAL(14,2),
  "paymentProof" VARCHAR(255),
  "soldAt" DATE NOT NULL,
  "installedAt" DATE,
  "notes" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SalesRecords_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Leads"("id") ON DELETE SET NULL
);
CREATE INDEX "SalesRecords_salespersonId_soldAt_idx" ON "SalesRecords"("salespersonId", "soldAt");
CREATE INDEX "SalesRecords_soldAt_idx" ON "SalesRecords"("soldAt");
CREATE INDEX "SalesRecords_customerId_idx" ON "SalesRecords"("customerId");
CREATE INDEX "SalesRecords_leadId_idx" ON "SalesRecords"("leadId");

CREATE TABLE "CustomerVehicles" (
  "id" SERIAL PRIMARY KEY,
  "customerId" INTEGER NOT NULL REFERENCES "Customers"("id") ON DELETE RESTRICT,
  "installationId" INTEGER UNIQUE REFERENCES "Installations"("id") ON DELETE SET NULL,
  "vehicleNumber" VARCHAR(80) NOT NULL,
  "deviceName" VARCHAR(255) NOT NULL,
  "installerName" VARCHAR(255),
  "installedAt" DATE NOT NULL,
  "expiresAt" DATE NOT NULL,
  "address" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "CustomerVehicles_customerId_installedAt_idx" ON "CustomerVehicles"("customerId", "installedAt");
CREATE INDEX "CustomerVehicles_vehicleNumber_idx" ON "CustomerVehicles"("vehicleNumber");
CREATE INDEX "CustomerVehicles_expiresAt_idx" ON "CustomerVehicles"("expiresAt");

CREATE TABLE "FuelCalibrations" (
  "id" SERIAL PRIMARY KEY,
  "customerVehicleId" INTEGER REFERENCES "CustomerVehicles"("id") ON DELETE SET NULL,
  "vehicleNumber" VARCHAR(80) NOT NULL,
  "sensorSerial" VARCHAR(100),
  "calibratedAt" DATE NOT NULL,
  "tankCapacity" DECIMAL(14,2),
  "notes" TEXT,
  "importedBy" VARCHAR(255),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "FuelCalibrations_vehicleNumber_calibratedAt_idx" ON "FuelCalibrations"("vehicleNumber", "calibratedAt");

CREATE TABLE "InstallationPayments" (
  "id" SERIAL PRIMARY KEY,
  "installationId" INTEGER NOT NULL REFERENCES "Installations"("id") ON DELETE RESTRICT,
  "amount" DECIMAL(14,2) NOT NULL,
  "method" VARCHAR(20) NOT NULL,
  "date" DATE NOT NULL,
  "reference" VARCHAR(255),
  "recordedBy" VARCHAR(255),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "InstallationPayments_installationId_date_idx" ON "InstallationPayments"("installationId", "date");

CREATE TABLE "ExpenseRecords" (
  "id" SERIAL PRIMARY KEY,
  "category" VARCHAR(40) NOT NULL,
  "item" VARCHAR(100) NOT NULL,
  "vendor" VARCHAR(255),
  "amount" DECIMAL(14,2) NOT NULL,
  "date" DATE NOT NULL,
  "notes" TEXT,
  "receipt" VARCHAR(255),
  "recordedBy" VARCHAR(255),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ExpenseRecords_category_date_idx" ON "ExpenseRecords"("category", "date");
CREATE INDEX "ExpenseRecords_date_idx" ON "ExpenseRecords"("date");
