const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { readCalibrationWorkbook, oneYearAfter, normalizeVehicle } = require('../routes/crmExpansion');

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
