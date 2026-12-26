const express = require('express');
const multer = require('multer');
const ExcelJS = require('exceljs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { prisma } = require('../config/prisma');
const { authMiddleware, checkRole } = require('../middleware/auth');
const { currentDateOnly, toDateOnly } = require('../utils/prismaData');
const { dateOnly } = require('../services/gpsRenewals');

const router = express.Router();
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
const SALES = ['super_admin', 'director', 'sales_manager', 'sales_executive'];
const FIELD = ['super_admin', 'director', 'installation_manager', 'gps_installer', 'cctv_technician'];
const FINANCE = ['super_admin', 'director', 'accounts'];
const INSTALLATIONS_VIEW = [...new Set([...FIELD, 'website_developer', 'accounts'])];
const uploadDir = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'));
fs.mkdirSync(uploadDir, { recursive: true });
const imageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, done) => done(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) });
const workbookUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
const bad = (message, status = 400) => { const error = new Error(message); error.status = status; throw error; };
const idOf = value => { const id = Number(value); if (!Number.isSafeInteger(id) || id < 1) bad('Invalid record ID.'); return id; };
const money = value => { const number = Number(value); if (!Number.isFinite(number) || number <= 0 || number > 999999999999.99) bad('Enter a positive amount.'); return Math.round(number * 100) / 100; };
const optionalMoney = value => value === '' || value == null ? null : money(value);
const requiredDate = value => { const result = dateOnly(value); if (!result) bad('Enter a valid date.'); return toDateOnly(result); };
const optionalDate = value => value ? requiredDate(value) : null;
const pageOf = query => ({ skip: (Math.max(1, Number(query.page) || 1) - 1) * Math.min(100, Math.max(1, Number(query.pageSize) || 25)), take: Math.min(100, Math.max(1, Number(query.pageSize) || 25)) });
const dateWhere = query => ({ ...(query.from ? { gte: requiredDate(query.from) } : {}), ...(query.to ? { lte: requiredDate(query.to) } : {}) });
const oneYearAfter = installedAt => { const date = new Date(installedAt); date.setUTCFullYear(date.getUTCFullYear() + 1); return date; };
const normalizeVehicle = value => String(value || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
const fileType = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
async function saveImage(file) {
  if (!file) bad('Select a JPEG, PNG, or WebP image.');
  const filename = `${crypto.randomUUID()}${fileType[file.mimetype]}`;
  await fs.promises.writeFile(path.join(uploadDir, filename), file.buffer, { flag: 'wx' });
  return filename;
}

router.get('/staff-options', authMiddleware, checkRole([...SALES, ...FIELD, ...FINANCE]), asyncRoute(async (_req, res) => {
  res.json(await prisma.users.findMany({ where: { role: { in: [...new Set([...SALES, ...FIELD])] } }, select: { id: true, name: true, role: true }, orderBy: { name: 'asc' } }));
}));

router.get('/dashboard/overview', authMiddleware, asyncRoute(async (req, res) => {
  const role = req.user.role;
  const canSales = SALES.includes(role) || FINANCE.includes(role);
  const canExpenses = FINANCE.includes(role);
  const canInstallations = INSTALLATIONS_VIEW.includes(role);
  const canVehicles = ['super_admin', 'director', 'sales_manager', 'sales_executive', 'installation_manager', 'accounts'].includes(role);
  const canCalibration = FIELD.includes(role);

  const today = currentDateOnly();
  const month = today.slice(0, 7);
  const monthStart = toDateOnly(`${month}-01`);
  const nextMonth = new Date(`${month}-01T00:00:00Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const trendStart = new Date(`${month}-01T00:00:00Z`);
  trendStart.setUTCMonth(trendStart.getUTCMonth() - 5);
  const monthRange = { gte: monthStart, lt: nextMonth };

  const saleWhere = { soldAt: monthRange, ...(role === 'sales_executive' ? { salespersonId: req.user.id } : {}) };
  const recentSaleWhere = role === 'sales_executive' ? { salespersonId: req.user.id } : {};
  const installationWhere = {};
  if (role === 'gps_installer') {
    installationWhere.type = 'GPS';
    if (req.user.name) installationWhere.installer = { equals: req.user.name, mode: 'insensitive' };
  } else if (role === 'cctv_technician') {
    installationWhere.type = 'CCTV';
    if (req.user.name) installationWhere.OR = [
      { tech: { equals: req.user.name, mode: 'insensitive' } },
      { installer: { equals: req.user.name, mode: 'insensitive' } }
    ];
  } else if (role === 'website_developer') installationWhere.type = 'Website';
  const [saleCount, saleSum, recentSales, expenseCount, expenseSum,
    openInstallations, recentInstallations, vehicleCount, calibrationCount,
    salesTrendRows, expenseTrendRows, installationMixRows] = await Promise.all([
    canSales ? prisma.salesRecords.count({ where: saleWhere }) : null,
    canSales ? prisma.salesRecords.aggregate({ where: saleWhere, _sum: { amount: true, paymentAmount: true } }) : null,
    canSales ? prisma.salesRecords.findMany({ where: recentSaleWhere, orderBy: [{ soldAt: 'desc' }, { id: 'desc' }], take: 5,
      select: { id: true, soldAt: true, amount: true, paymentAmount: true, deviceName: true, customerName: true,
        Customers: { select: { name: true } }, Users: { select: { name: true } } } }) : [],
    canExpenses ? prisma.expenseRecords.count({ where: { date: monthRange } }) : null,
    canExpenses ? prisma.expenseRecords.aggregate({ where: { date: monthRange }, _sum: { amount: true } }) : null,
    canInstallations ? prisma.installations.count({ where: { ...installationWhere, status: { in: ['Pending', 'In_Progress'] } } }) : null,
    canInstallations ? prisma.installations.findMany({ where: installationWhere, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 5,
      select: { id: true, customer: true, type: true, status: true, date: true, createdAt: true } }) : [],
    canVehicles ? prisma.customerVehicles.count() : null,
    canCalibration ? prisma.fuelCalibrations.count({ where: { calibratedAt: monthRange } }) : null,
    canSales ? prisma.salesRecords.groupBy({ by: ['soldAt'],
      where: { soldAt: { gte: trendStart, lt: nextMonth }, ...recentSaleWhere },
      _sum: { amount: true, paymentAmount: true } }) : [],
    canExpenses ? prisma.expenseRecords.groupBy({ by: ['date'],
      where: { date: { gte: trendStart, lt: nextMonth } }, _sum: { amount: true } }) : [],
    canInstallations ? prisma.installations.groupBy({ by: ['type', 'status'],
      where: { ...installationWhere, status: { in: ['Pending', 'In_Progress'] } },
      _count: { id: true } }) : []
  ]);

  const financialMonths = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(trendStart);
    date.setUTCMonth(date.getUTCMonth() + index);
    const key = date.toISOString().slice(0, 7);
    return { month: key, label: date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
      sales: 0, received: 0, ...(canExpenses ? { expenses: 0 } : {}) };
  });
  const financialByMonth = new Map(financialMonths.map(row => [row.month, row]));
  for (const row of salesTrendRows) {
    const target = financialByMonth.get(dateOnly(row.soldAt).slice(0, 7));
    if (target) { target.sales += Number(row._sum.amount || 0); target.received += Number(row._sum.paymentAmount || 0); }
  }
  for (const row of expenseTrendRows) {
    const target = financialByMonth.get(dateOnly(row.date).slice(0, 7));
    if (target) target.expenses += Number(row._sum.amount || 0);
  }
  const installationMix = ['GPS', 'CCTV', 'Website'].map(type => ({ type,
    count: installationMixRows.filter(row => row.type === type).reduce((sum, row) => sum + row._count.id, 0) }));

  res.json({ month,
    sales: canSales ? { count: saleCount, amount: Number(saleSum._sum.amount || 0),
      received: Number(saleSum._sum.paymentAmount || 0), recent: recentSales.map(row => ({
        id: row.id, date: dateOnly(row.soldAt), customer: row.customerName || row.Customers?.name || '—',
        salesperson: row.Users?.name || '—', device: row.deviceName,
        amount: Number(row.amount), received: Number(row.paymentAmount || 0) })) } : null,
    expenses: canExpenses ? { count: expenseCount, amount: Number(expenseSum._sum.amount || 0) } : null,
    installations: canInstallations ? { open: openInstallations, recent: recentInstallations.map(row => ({
      id: row.id, customer: row.customer, type: row.type, status: row.status,
      date: dateOnly(row.date || row.createdAt) })), mix: installationMix,
      pending: installationMixRows.filter(row => row.status === 'Pending').reduce((sum, row) => sum + row._count.id, 0),
      inProgress: installationMixRows.filter(row => row.status === 'In_Progress').reduce((sum, row) => sum + row._count.id, 0) } : null,
    financialTrend: canSales ? { months: financialMonths, hasExpenses: canExpenses } : null,
    vehicles: canVehicles ? { count: vehicleCount } : null,
    calibrations: canCalibration ? { thisMonth: calibrationCount } : null
  });
}));

router.get('/sales-records', authMiddleware, checkRole([...SALES, ...FINANCE]), asyncRoute(async (req, res) => {
  const where = { ...(req.query.salespersonId ? { salespersonId: idOf(req.query.salespersonId) } : {}),
    ...((req.query.from || req.query.to) ? { soldAt: dateWhere(req.query) } : {}) };
  if (req.user.role === 'sales_executive') where.salespersonId = req.user.id;
  const [rows, total, sum] = await Promise.all([
    prisma.salesRecords.findMany({ where, orderBy: [{ soldAt: 'desc' }, { id: 'desc' }], include: { Customers: { select: { name: true, phone: true, address: true } }, Users: { select: { name: true } } }, ...pageOf(req.query) }),
    prisma.salesRecords.count({ where }), prisma.salesRecords.aggregate({ where, _sum: { amount: true, paymentAmount: true } })
  ]);
  res.json({ rows, total, amount: Number(sum._sum.amount || 0), received: Number(sum._sum.paymentAmount || 0) });
}));

router.get('/sales-records/report', authMiddleware, checkRole([...SALES, ...FINANCE]), asyncRoute(async (req, res) => {
  const month = String(req.query.month || currentDateOnly().slice(0, 7));
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) bad('Use a valid YYYY-MM month.');
  const next = new Date(`${month}-01T00:00:00Z`); next.setUTCMonth(next.getUTCMonth() + 1);
  const where = { soldAt: { gte: toDateOnly(`${month}-01`), lt: next },
    ...(req.user.role === 'sales_executive' ? { salespersonId: req.user.id } : {}) };
  const rows = await prisma.salesRecords.groupBy({ by: ['salespersonId', 'soldAt'], where,
    _count: { id: true }, _sum: { amount: true, paymentAmount: true }, orderBy: [{ soldAt: 'asc' }, { salespersonId: 'asc' }] });
  const users = await prisma.users.findMany({ where: { id: { in: [...new Set(rows.map(row => row.salespersonId))] } }, select: { id: true, name: true } });
  const names = new Map(users.map(user => [user.id, user.name]));
  res.json(rows.map(row => ({ date: dateOnly(row.soldAt), salespersonId: row.salespersonId, salesperson: names.get(row.salespersonId) || 'Unknown',
    count: row._count.id, amount: Number(row._sum.amount || 0), received: Number(row._sum.paymentAmount || 0) })));
}));

router.post('/sales-records', authMiddleware, checkRole(SALES), asyncRoute(async (req, res) => {
  const customerId = req.body.customerId ? idOf(req.body.customerId) : null;
  const salespersonId = req.user.role === 'sales_executive' ? req.user.id : idOf(req.body.salespersonId || req.user.id);
  const [customer, salesperson] = await Promise.all([
    customerId ? prisma.customers.findUnique({ where: { id: customerId }, select: { id: true, name: true } }) : null,
    prisma.users.findUnique({ where: { id: salespersonId }, select: { id: true, role: true } })
  ]);
  if (customerId && !customer) bad('Customer not found.');
  if (!salesperson || !SALES.includes(salesperson.role)) bad('Select a valid salesperson.');
  const customerName = String(req.body.customerName || customer?.name || '').trim();
  if (!customerName || customerName.length > 255) bad('Enter a customer name (up to 255 characters).');
  if (customer && customer.name.trim().toLowerCase() !== customerName.toLowerCase()) bad('Customer name does not match the linked customer.');
  const leadId = req.body.leadId ? idOf(req.body.leadId) : null;
  if (leadId) {
    const lead = await prisma.leads.findUnique({ where: { id: leadId }, select: { convertedCustomerId: true, status: true } });
    if (!customerId || !lead || lead.convertedCustomerId !== customerId || !['Won', 'Converted'].includes(lead.status)) bad('The lead must be won and linked to this customer.');
  }
  const deviceName = String(req.body.deviceName || '').trim();
  if (!deviceName || deviceName.length > 255) bad('Device name is required.');
  const address = String(req.body.address || '').trim();
  if (!address || address.length > 1000) bad('Enter a customer address or location (up to 1000 characters).');
  const record = await prisma.salesRecords.create({ data: { customerId, customerName, salespersonId, leadId, deviceName,
    address,
    amount: money(req.body.amount), paymentAmount: optionalMoney(req.body.paymentAmount),
    soldAt: requiredDate(req.body.soldAt || currentDateOnly()), installedAt: optionalDate(req.body.installedAt),
    notes: String(req.body.notes || '').trim().slice(0, 2000) || null } });
  res.status(201).json(record);
}));

router.post('/sales-records/:id/proof', authMiddleware, checkRole(SALES), imageUpload.single('proof'), asyncRoute(async (req, res) => {
  const record = await prisma.salesRecords.findUnique({ where: { id: idOf(req.params.id) } });
  if (!record) bad('Sale not found.', 404);
  if (req.user.role === 'sales_executive' && record.salespersonId !== req.user.id) bad('Access denied.', 403);
  const filename = await saveImage(req.file);
  try {
    const updated = await prisma.salesRecords.update({ where: { id: record.id }, data: { paymentProof: filename,
      ...(req.body.paymentAmount ? { paymentAmount: money(req.body.paymentAmount) } : {}) } });
    if (record.paymentProof) fs.promises.unlink(path.join(uploadDir, path.basename(record.paymentProof))).catch(() => {});
    res.json(updated);
  } catch (error) { fs.promises.unlink(path.join(uploadDir, filename)).catch(() => {}); throw error; }
}));

router.get('/sales-records/:id/proof', authMiddleware, checkRole([...SALES, ...FINANCE]), asyncRoute(async (req, res) => {
  const record = await prisma.salesRecords.findUnique({ where: { id: idOf(req.params.id) } });
  if (!record?.paymentProof) bad('Payment proof not found.', 404);
  if (req.user.role === 'sales_executive' && record.salespersonId !== req.user.id) bad('Access denied.', 403);
  const filename = path.join(uploadDir, path.basename(record.paymentProof));
  if (!fs.existsSync(filename)) bad('Payment proof file is missing.', 404);
  res.sendFile(filename);
}));

router.get('/customers/:id/vehicles', authMiddleware, checkRole([...SALES, ...FIELD, ...FINANCE]), asyncRoute(async (req, res) => {
  const customerId = idOf(req.params.id);
  if (!await prisma.customers.findUnique({ where: { id: customerId }, select: { id: true } })) bad('Customer not found.', 404);
  res.json(await prisma.customerVehicles.findMany({ where: { customerId }, orderBy: [{ installedAt: 'desc' }, { id: 'desc' }],
    include: { Installations: { select: { id: true, reportPhoto: true, type: true } } } }));
}));

router.get('/customers/:id/installations', authMiddleware, checkRole([...SALES, ...FIELD, ...FINANCE]), asyncRoute(async (req, res) => {
  const customerId = idOf(req.params.id);
  if (!await prisma.customers.findUnique({ where: { id: customerId }, select: { id: true } })) bad('Customer not found.', 404);
  res.json(await prisma.installations.findMany({ where: { customerId }, orderBy: [{ date: 'desc' }, { id: 'desc' }],
    select: { id: true, type: true, customer: true, phone: true, location: true, site: true, vehicle: true,
      deviceType: true, installer: true, tech: true, serviceType: true, material: true, date: true,
      status: true, reportPhoto: true } }));
}));

router.post('/customers/:id/vehicles', authMiddleware, checkRole([...SALES, ...FIELD]), asyncRoute(async (req, res) => {
  const customerId = idOf(req.params.id);
  if (!await prisma.customers.findUnique({ where: { id: customerId }, select: { id: true } })) bad('Customer not found.', 404);
  const vehicleNumber = String(req.body.vehicleNumber || '').trim().toUpperCase();
  const deviceName = String(req.body.deviceName || '').trim();
  if (!vehicleNumber || !deviceName || vehicleNumber.length > 80 || deviceName.length > 255) bad('Vehicle number and device name are required.');
  const installedAt = requiredDate(req.body.installedAt);
  const record = await prisma.customerVehicles.create({ data: { customerId, vehicleNumber, deviceName, installedAt,
    expiresAt: req.body.expiresAt ? requiredDate(req.body.expiresAt) : oneYearAfter(installedAt),
    installerName: String(req.body.installerName || '').trim().slice(0, 255) || null,
    address: String(req.body.address || '').trim().slice(0, 2000) || null } });
  res.status(201).json(record);
}));

router.get('/expenses', authMiddleware, checkRole(FINANCE), asyncRoute(async (req, res) => {
  const where = { ...(req.query.category ? { category: String(req.query.category) } : {}),
    ...((req.query.from || req.query.to) ? { date: dateWhere(req.query) } : {}) };
  const [rows, total, sum] = await Promise.all([
    prisma.expenseRecords.findMany({ where, orderBy: [{ date: 'desc' }, { id: 'desc' }], ...pageOf(req.query) }),
    prisma.expenseRecords.count({ where }), prisma.expenseRecords.aggregate({ where, _sum: { amount: true } })
  ]);
  res.json({ rows, total, amount: Number(sum._sum.amount || 0) });
}));

router.post('/expenses', authMiddleware, checkRole(FINANCE), asyncRoute(async (req, res) => {
  const category = String(req.body.category || '');
  const allowed = ['General', 'IT & Software', 'Communications'];
  if (!allowed.includes(category)) bad('Select an expense category.');
  const item = String(req.body.item || '').trim();
  if (!item || item.length > 100) bad('Expense item is required.');
  const record = await prisma.expenseRecords.create({ data: { category, item, amount: money(req.body.amount),
    date: requiredDate(req.body.date || currentDateOnly()), vendor: String(req.body.vendor || '').trim().slice(0, 255) || null,
    notes: String(req.body.notes || '').trim().slice(0, 2000) || null, recordedBy: req.user.name } });
  res.status(201).json(record);
}));

router.delete('/expenses/:id', authMiddleware, checkRole(FINANCE), asyncRoute(async (req, res) => {
  const id = idOf(req.params.id);
  const existing = await prisma.expenseRecords.findUnique({ where: { id } });
  if (!existing) bad('Expense not found.', 404);
  await prisma.expenseRecords.delete({ where: { id } });
  res.json({ deleted: id });
}));

router.get('/inventory/report', authMiddleware, checkRole([...FIELD, ...FINANCE, 'sales_manager', 'website_developer']), asyncRoute(async (_req, res) => {
  const groups = await prisma.inventories.groupBy({ by: ['category'], _count: { id: true }, _sum: { stock: true }, orderBy: { category: 'asc' } });
  res.json(groups.map(group => ({ category: group.category, products: group._count.id, units: group._sum.stock || 0 })));
}));

router.get('/installations/:id/payments', authMiddleware, checkRole([...FIELD, ...FINANCE]), asyncRoute(async (req, res) => {
  const installationId = idOf(req.params.id);
  const installation = await prisma.installations.findUnique({ where: { id: installationId }, select: { type: true } });
  if (!installation || installation.type !== 'CCTV') bad('CCTV job not found.', 404);
  res.json(await prisma.installationPayments.findMany({ where: { installationId }, orderBy: [{ date: 'desc' }, { id: 'desc' }] }));
}));

router.post('/installations/:id/payments', authMiddleware, checkRole(FINANCE), asyncRoute(async (req, res) => {
  const installationId = idOf(req.params.id);
  const installation = await prisma.installations.findUnique({ where: { id: installationId }, select: { type: true } });
  if (!installation || installation.type !== 'CCTV') bad('CCTV job not found.', 404);
  const method = String(req.body.method || '');
  if (!['Cash', 'Online'].includes(method)) bad('Choose Cash or Online.');
  const record = await prisma.installationPayments.create({ data: { installationId, method,
    amount: money(req.body.amount), date: requiredDate(req.body.date || currentDateOnly()),
    reference: String(req.body.reference || '').trim().slice(0, 255) || null, recordedBy: req.user.name } });
  res.status(201).json(record);
}));

const CALIBRATION_HEADERS = ['Vehicle Number', 'Sensor Serial', 'Calibration Date', 'Tank Capacity', 'Notes'];
router.get('/fuel-calibrations/template.xlsx', authMiddleware, checkRole(FIELD), asyncRoute(async (_req, res) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Fuel Sensor Calibration');
  sheet.addRow(CALIBRATION_HEADERS);
  sheet.columns = [22, 22, 20, 18, 40].map(width => ({ width }));
  sheet.getRow(1).font = { bold: true };
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="fuel-calibration-template.xlsx"');
  res.send(Buffer.from(await workbook.xlsx.writeBuffer()));
}));

async function readCalibrationWorkbook(file) {
  if (!file || !/\.xlsx$/i.test(file.originalname)) bad('Select an .xlsx calibration workbook.');
  const workbook = new ExcelJS.Workbook();
  try { await workbook.xlsx.load(file.buffer); } catch { bad('The workbook could not be read.'); }
  const sheet = workbook.worksheets[0];
  if (!sheet) bad('The workbook has no sheet.');
  if (sheet.rowCount > 2001) bad('Import at most 2000 calibration rows.');
  const headers = CALIBRATION_HEADERS.map((_, i) => String(sheet.getRow(1).getCell(i + 1).text || '').trim().toLowerCase());
  if (headers.some((header, i) => header !== CALIBRATION_HEADERS[i].toLowerCase())) bad('Use the downloadable calibration template and keep its column headings.');
  const rows = []; const errors = [];
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const cells = CALIBRATION_HEADERS.map((_, i) => {
      const cell = sheet.getRow(rowNumber).getCell(i + 1);
      return i === 2 && (cell.value instanceof Date || typeof cell.value === 'number')
        ? cell.value : cell.text.trim();
    });
    if (cells.every(value => !value)) continue;
    const [vehicleNumber, sensorSerial, rawDate, capacity, notes] = cells;
    const calibratedAt = dateOnly(rawDate);
    const tankCapacity = capacity ? Number(capacity) : null;
    if (!normalizeVehicle(vehicleNumber) || !calibratedAt || capacity && (!Number.isFinite(tankCapacity) || tankCapacity <= 0)) {
      errors.push({ rowNumber, message: 'Enter a vehicle number, valid calibration date, and positive tank capacity.' }); continue;
    }
    rows.push({ rowNumber, vehicleNumber: vehicleNumber.toUpperCase(), sensorSerial: sensorSerial.slice(0, 100),
      calibratedAt, tankCapacity, notes: notes.slice(0, 2000) });
  }
  return { rows, errors };
}

router.post('/fuel-calibrations/preview', authMiddleware, checkRole(FIELD), workbookUpload.single('file'), asyncRoute(async (req, res) => {
  const parsed = await readCalibrationWorkbook(req.file);
  res.json({ ...parsed, importableCount: parsed.rows.length });
}));
router.post('/fuel-calibrations/import', authMiddleware, checkRole(FIELD), workbookUpload.single('file'), asyncRoute(async (req, res) => {
  const parsed = await readCalibrationWorkbook(req.file);
  if (parsed.errors.length) bad(`Fix ${parsed.errors.length} invalid row(s) before importing.`);
  const vehicles = await prisma.customerVehicles.findMany({ select: { id: true, vehicleNumber: true } });
  const vehicleIds = new Map(vehicles.map(row => [normalizeVehicle(row.vehicleNumber), row.id]));
  const existing = await prisma.fuelCalibrations.findMany({ where: { calibratedAt: { in: [...new Set(parsed.rows.map(row => row.calibratedAt))].map(toDateOnly) } },
    select: { vehicleNumber: true, sensorSerial: true, calibratedAt: true } });
  const key = row => `${normalizeVehicle(row.vehicleNumber)}|${dateOnly(row.calibratedAt)}|${String(row.sensorSerial || '').toUpperCase()}`;
  const seen = new Set(existing.map(key));
  const create = parsed.rows.filter(row => { const candidate = key(row); if (seen.has(candidate)) return false; seen.add(candidate); return true; });
  if (create.length) await prisma.fuelCalibrations.createMany({ data: create.map(row => ({
    vehicleNumber: row.vehicleNumber, sensorSerial: row.sensorSerial || null, calibratedAt: toDateOnly(row.calibratedAt),
    tankCapacity: row.tankCapacity, notes: row.notes || null, customerVehicleId: vehicleIds.get(normalizeVehicle(row.vehicleNumber)) || null,
    importedBy: req.user.name
  })) });
  res.json({ imported: create.length, skipped: parsed.rows.length - create.length });
}));
router.get('/fuel-calibrations', authMiddleware, checkRole(FIELD), asyncRoute(async (req, res) => {
  const where = req.query.vehicleNumber ? { vehicleNumber: { contains: String(req.query.vehicleNumber), mode: 'insensitive' } } : {};
  const [rows, total] = await Promise.all([
    prisma.fuelCalibrations.findMany({ where, orderBy: [{ calibratedAt: 'desc' }, { id: 'desc' }], ...pageOf(req.query) }),
    prisma.fuelCalibrations.count({ where })
  ]);
  res.json({ rows, total });
}));

module.exports = { router, oneYearAfter, normalizeVehicle, readCalibrationWorkbook };
