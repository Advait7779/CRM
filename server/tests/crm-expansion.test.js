const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ExcelJS = require('exceljs');
const { readCalibrationWorkbook, oneYearAfter, normalizeVehicle } = require('../routes/crmExpansion');
const { recoverSalesMigrationOrder, MIGRATION_NAME } = require('../scripts/recover-sales-migration');

test('sales table migration runs before its address migration', () => {
  const migrations = fs.readdirSync(path.join(__dirname, '../prisma/migrations')).sort();
  const create = migrations.indexOf('20261224_000001_sales_vehicle_expense_workflows');
  const address = migrations.indexOf('20261224_sales_address');
  assert.ok(create >= 0 && address > create);
});

test('deployment clears only the known failed address migration before the sales table exists', async () => {
  const calls = [];
  const db = { query: async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes('public._prisma_migrations')) return { rows: [{ name: '_prisma_migrations' }] };
    if (sql.includes('ORDER BY started_at')) return { rows: [{ finished_at: null, rolled_back_at: null }] };
    return { rows: [{ name: null }] };
  } };
  const resolved = [];
  assert.equal(await recoverSalesMigrationOrder(db, async name => resolved.push(name)), true);
  assert.deepEqual(resolved, [MIGRATION_NAME]);
  assert.deepEqual(calls[1].params, [MIGRATION_NAME]);

  const partialDb = { query: async sql => sql.includes('public._prisma_migrations')
    ? { rows: [{ name: '_prisma_migrations' }] }
    : sql.includes('ORDER BY started_at')
      ? { rows: [{ finished_at: null, rolled_back_at: null }] }
      : { rows: [{ name: 'SalesRecords' }] } };
  await assert.rejects(recoverSalesMigrationOrder(partialDb, async name => resolved.push(name)), /manual review/);
  assert.deepEqual(resolved, [MIGRATION_NAME]);
});

test('calibration workbook accepts Excel dates and rejects bad rows before import', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Fuel Sensor Calibration');
  sheet.addRow(['Vehicle Number', 'Sensor Serial', 'Calibration Date', 'Tank Capacity', 'Notes']);
  sheet.addRow(['MH 12 AB 1234', 'S-2', new Date('2026-12-24T00:00:00Z'), 120, 'Full tank']);
  sheet.addRow(['', 'S-3', new Date('2026-12-25T00:00:00Z'), 100, '']);
  const file = { originalname: 'calibration.xlsx', buffer: Buffer.from(await workbook.xlsx.writeBuffer()) };
  const result = await readCalibrationWorkbook(file);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].calibratedAt, '2026-12-24');
  assert.equal(result.errors.length, 1);
  assert.equal(normalizeVehicle(result.rows[0].vehicleNumber), 'MH12AB1234');
  assert.equal(oneYearAfter(new Date('2026-12-24T00:00:00Z')).toISOString().slice(0, 10), '2027-12-24');
});
