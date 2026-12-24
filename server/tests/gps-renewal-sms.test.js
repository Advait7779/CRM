const test = require('node:test');
const assert = require('node:assert/strict');
const { mobileFromContact, eligibleForExpiredSms, smsRecipientsForFilter, renewalSmsUrl, sendGpsRenewalSms } = require('../services/gpsRenewalSms');

const record = {
  id: 1,
  customer: 'Om sai sales',
  contactNo: '9049456804(C), 8282982829(H)',
  imeiNo: '350644270286694',
  vehicleNumber: 'MH12PQ5657',
  nextDue: new Date('2026-08-13T00:00:00.000Z'),
  renewalDate: null,
  confirmedAt: null
};

test('GPS SMS uses the customer mobile and only expired unconfirmed records', () => {
  assert.equal(mobileFromContact(record.contactNo), '9049456804');
  assert.equal(mobileFromContact('Not provided'), '');
  assert.equal(mobileFromContact('+91 9876543210'), '9876543210');
  assert.equal(mobileFromContact('8282982829(H)'), '');
  assert.equal(mobileFromContact('8282982829, 9049456804(C)'), '9049456804');
  assert.equal(mobileFromContact('9049456804(H)'), '');
  assert.equal(eligibleForExpiredSms(record, '2026-10-24'), true);
  assert.equal(eligibleForExpiredSms({ ...record, nextDue: new Date('2026-10-24T00:00:00Z') }, '2026-10-24'), false);
  assert.equal(eligibleForExpiredSms({ ...record, nextDue: new Date('2026-10-28T00:00:00Z') }, '2026-10-24'), false);
  assert.equal(eligibleForExpiredSms({ ...record, renewalDate: new Date() }, '2026-10-24'), false);
  assert.equal(eligibleForExpiredSms({ ...record, confirmedAt: new Date() }, '2026-10-24'), false);
});

test('SMS preview selects one customer number per expired vehicle and excludes future dates', () => {
  const now = new Date('2026-11-24T08:00:00Z');
  const rows = [
    record,
    { ...record, id: 2, vehicleNumber: 'MH 12 PQ 5657', contactNo: '8282982829(H)' },
    { ...record, id: 3, vehicleNumber: 'MH12PQ5658', nextDue: new Date('2026-11-28T00:00:00Z') },
    { ...record, id: 4, vehicleNumber: 'MH12PQ5659', contactNo: '8282982829(H)' },
    { ...record, id: 5, vehicleNumber: 'MH12PQ5660', expiredSmsStatus: 'sent' },
    { ...record, id: 6, vehicleNumber: 'MH12PQ5661', confirmedAt: new Date() }
  ];
  const august = smsRecipientsForFilter(rows, { mode: 'range', from: '2026-08-01', to: '2026-08-31' }, now);
  assert.deepEqual(august.recipients.map(row => row.id), [1]);
  assert.deepEqual(august.summary, { matchedVehicles: 4, duplicates: 1, notExpired: 0, alreadySent: 1, pending: 0, confirmed: 1, missingMobile: 1 });
  const future = smsRecipientsForFilter(rows, { mode: 'range', from: '2026-11-28', to: '2026-11-28' }, now);
  assert.deepEqual(future.recipients.map(row => row.id), []);
  assert.equal(future.summary.notExpired, 1);
  const today = smsRecipientsForFilter([{ ...record, id: 7, nextDue: new Date('2026-11-24T00:00:00Z') }], { mode: 'all' }, now);
  assert.deepEqual(today.recipients, []);
  assert.equal(today.summary.notExpired, 1);
  const all = smsRecipientsForFilter(rows, { mode: 'all' }, now);
  assert.deepEqual(all.recipients.map(row => row.id), [1]);
  assert.equal(all.summary.notExpired, 1);

  const confirmedDuplicate = smsRecipientsForFilter([
    record,
    { ...record, id: 8, vehicleNumber: 'MH 12 PQ 5657', confirmedAt: now }
  ], { mode: 'all' }, now);
  assert.deepEqual(confirmedDuplicate.recipients, []);
  assert.equal(confirmedDuplicate.summary.confirmed, 1);
});

test('GPS SMS substitutes the phone and message fields without changing the template ID', () => {
  const url = new URL(renewalSmsUrl('https://provider.example/send?number=0000000000&sms=Hello+%7Bname%7D%2C+%7Bvehicle%7D+expired+%7Bexpiry_date%7D&templateid=123', record));
  assert.equal(url.searchParams.get('number'), '9049456804');
  assert.equal(url.searchParams.get('sms'), 'Hello Om sai sales, MH12PQ5657 expired 2026-08-13');
  assert.equal(url.searchParams.get('templateid'), '123');
});

test('renewal SMS maps the first [alp] to customer and the second to vehicle', () => {
  const template = 'https://provider.example/send?number=9876543210&sms=Dear+%5Balp%5D%2C+tracking+for+%5Balp%5D+has+expired.&templateid=456';
  const url = new URL(renewalSmsUrl(template, record));
  assert.equal(url.searchParams.get('number'), '9049456804');
  assert.equal(url.searchParams.get('sms'), 'Dear Om sai sales, tracking for MH12PQ5657 has expired.');
  assert.equal(url.searchParams.get('templateid'), '456');
});

test('GPS SMS treats a provider rejection as failed', async () => {
  const template = 'https://provider.example/send?number={phone}&sms=Reminder';
  await assert.rejects(sendGpsRenewalSms(template, record, async () => ({ ok: true, status: 200, text: async () => 'Unauthorized' })), /rejected/);
  await assert.rejects(sendGpsRenewalSms(template, record, async () => ({ ok: false, status: 403 })), /HTTP 403/);
  await sendGpsRenewalSms(template, record, async () => ({ ok: true, status: 200, text: async () => '{"success":true}' }));
});
