const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'sales-customer-name-test-secret-only';
const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-sales-name-'));
process.env.UPLOAD_DIR = uploadDir;

const config = require('../config/prisma');
const user = { id: 7, name: 'Salesperson', role: 'sales_executive', email: 'sales@example.test', tokenVersion: 0 };
const created = [];
const prisma = {
  users: { async findUnique() { return user; } },
  customers: { async findUnique({ where }) { return where.id === 5 ? { id: 5, name: 'Existing Buyer' } : null; } },
  salesRecords: { async create({ data }) { created.push(data); return { id: created.length, ...data }; } }
};
require.cache[require.resolve('../config/prisma')].exports = { ...config, prisma };
const { router } = require('../routes/crmExpansion');

test('sale accepts a typed customer name without creating or selecting a customer profile', async t => {
  t.after(() => fs.rmSync(uploadDir, { recursive: true, force: true }));
  const app = express();
  app.use(express.json());
  app.use('/api', router);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ message: error.message }));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/sales-records`;
  const token = jwt.sign({ id: user.id, tokenVersion: 0 }, process.env.JWT_SECRET);
  const save = body => fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const base = { address: 'Pune', deviceName: 'GPS tracker', amount: 3200, soldAt: '2026-12-26' };

  const typed = await save({ ...base, customerName: '  New Buyer  ' });
  assert.equal(typed.status, 201);
  assert.equal(created[0].customerName, 'New Buyer');
  assert.equal(created[0].customerId, null);
  assert.equal(created[0].salespersonId, user.id);

  const linked = await save({ ...base, customerId: 5, customerName: 'Existing Buyer' });
  assert.equal(linked.status, 201);
  assert.equal(created[1].customerId, 5);

  const mismatched = await save({ ...base, customerId: 5, customerName: 'Someone Else' });
  assert.equal(mismatched.status, 400);
  assert.equal(created.length, 2);
});
