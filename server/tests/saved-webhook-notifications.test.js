const test = require('node:test');
const assert = require('node:assert/strict');
const {
  WEBHOOK_SETTING_KEYS, JUSTDIAL_WEBHOOK_SETTING_KEYS, FACEBOOK_WEBHOOK_SETTING_KEYS, ALL_WEBHOOK_SETTING_KEYS,
  webhookUrlForPhone, webhookUrlForName, sendSavedWebhookNotifications, sendJustdialWebhookNotifications,
  sendWebsiteLeadWebhookNotifications, sendFacebookLeadWebhookNotifications, initializeFacebookWebhookSettings
} = require('../services/savedWebhookNotifications');

test('saved notification URLs replace number or phone and otherwise append phone', () => {
  assert.equal(
    webhookUrlForPhone('https://provider.example/send?key=abc&number=9876543210&template=welcome', '+91 90000 00000'),
    'https://provider.example/send?key=abc&number=919000000000&template=welcome'
  );
  assert.equal(
    webhookUrlForPhone('https://provider.example/voice?phone=0000000000', '90000-00000'),
    'https://provider.example/voice?phone=9000000000'
  );
  assert.equal(
    webhookUrlForPhone('https://provider.example/rcs?key=abc', '9000000000'),
    'https://provider.example/rcs?key=abc&phone=9000000000'
  );
  assert.equal(
    webhookUrlForPhone('https://provider.example/rcs?number={phone}', '9000000000'),
    'https://provider.example/rcs?number=9000000000'
  );
  assert.throws(() => webhookUrlForPhone('file:///tmp/test', '9000000000'), /HTTP or HTTPS/);
});

test('Justdial SMS name placeholders render without changing the template ID or API key', () => {
  const original = 'https://provider.example/send?key=%5Balp%5D&number=000&sms=Dear+%5Balp%5D%2C+welcome&templateid=123';
  const rendered = new URL(webhookUrlForName(webhookUrlForPhone(original, '9876543210'), 'Asha & Co'));
  assert.equal(rendered.searchParams.get('sms'), 'Dear Asha & Co, welcome');
  assert.equal(rendered.searchParams.get('number'), '9876543210');
  assert.equal(rendered.searchParams.get('key'), '[alp]');
  assert.equal(rendered.searchParams.get('templateid'), '123');
  assert.equal(new URL(webhookUrlForName('https://provider.example/send?sms=Dear+[alp]+and+{name}', 'Ravi')).searchParams.get('sms'), 'Dear Ravi and Ravi');
});

test('all four configured channels receive one request with the recipient number', async () => {
  const requested = [];
  const settings = Object.fromEntries(WEBHOOK_SETTING_KEYS.map((key) => [key, `https://provider.example/${key}?key=test&phone=0000000000`]));
  const prisma = {
    appSettings: {
      async findMany({ where }) {
        assert.deepEqual(where.key.in, WEBHOOK_SETTING_KEYS);
        return Object.entries(settings).map(([key, value]) => ({ key, value }));
      }
    }
  };
  const fetchImpl = async (url, options) => {
    requested.push({ url, options });
    return { ok: true, status: 200 };
  };
  const result = await sendSavedWebhookNotifications(prisma, '9876543210', fetchImpl);
  assert.equal(result.length, 4);
  assert.equal(requested.length, 4);
  assert.ok(requested.every(({ url, options }) => url.includes('phone=9876543210') && options.method === 'GET'));
});

test('Justdial sends the four URLs for the matching product group only', async () => {
  assert.equal(ALL_WEBHOOK_SETTING_KEYS.length, 34);
  assert.equal(JUSTDIAL_WEBHOOK_SETTING_KEYS.length, 12);
  assert.equal(FACEBOOK_WEBHOOK_SETTING_KEYS.length, 9);
  const requested = [];
  const prisma = { appSettings: { async findMany({ where }) {
    return where.key.in.map(key => ({ key, value: `https://provider.example/${key}?number=0000000000` }));
  } } };
  const fetchImpl = async url => { requested.push(url); return { ok: true, status: 200 }; };
  const cctv = await sendJustdialWebhookNotifications(prisma, { justdialProduct: 'CCTV' }, { mobile: '9876543210' }, fetchImpl);
  assert.equal(cctv.length, 4);
  assert.ok(cctv.every(item => item.key.startsWith('justdial_cctv_')));
  assert.ok(requested.every(url => url.includes('number=9876543210') && url.includes('justdial_cctv_')));
  requested.length = 0;
  const digital = await sendJustdialWebhookNotifications(prisma, { justdialProduct: 'Website Development' }, { mobile: '9000000000' }, fetchImpl);
  assert.equal(digital.length, 4);
  assert.ok(requested.every(url => url.includes('justdial_digital_')));
});

test('Justdial SMS request contains the lead name from the callback', async () => {
  const prisma = { appSettings: { async findMany() {
    return [{ key: 'justdial_cctv_sms_webhook_url', value: 'https://provider.example/send?number=000&sms=Dear+%5Balp%5D%2C+thank+you&templateid=123' }];
  } } };
  const requested = [];
  await sendJustdialWebhookNotifications(prisma, { id: 42, name: 'Mr Parag', justdialProduct: 'CCTV' }, { mobile: '9876543210' }, async url => {
    requested.push(url);
    return { ok: true, status: 200 };
  });
  assert.equal(requested.length, 1);
  const url = new URL(requested[0]);
  assert.equal(url.searchParams.get('sms'), 'Dear Mr Parag, thank you');
  assert.equal(url.searchParams.get('number'), '9876543210');
});

test('Justdial respects DNC flags and does not send messages to landlines', async () => {
  const requested = [];
  const prisma = { appSettings: { async findMany({ where }) {
    return where.key.in.map(key => ({ key, value: `https://provider.example/${key}?phone={phone}` }));
  } } };
  const fetchImpl = async url => { requested.push(url); return { ok: true, status: 200 }; };
  const lead = { justdialProduct: 'GPS & Fuel Sensor' };
  await sendJustdialWebhookNotifications(prisma, lead, { mobile: '9876543210', dncmobile: '1', phone: '02224100086', dncphone: '0' }, fetchImpl);
  assert.equal(requested.length, 1);
  assert.match(requested[0], /justdial_gps_fuel_voice_webhook_url/);
  assert.match(requested[0], /phone=02224100086/);
  requested.length = 0;
  await sendJustdialWebhookNotifications(prisma, lead, { mobile: '9876543210', dncmobile: '1', phone: '02224100086', dncphone: '1' }, fetchImpl);
  assert.equal(requested.length, 0);
  await sendJustdialWebhookNotifications(prisma, { justdialProduct: 'Unclassified' }, { mobile: '9876543210' }, fetchImpl);
  assert.equal(requested.length, 0);
});

test('Website leads trigger configured digital services webhooks with phone and name', async () => {
  const requested = [];
  const prisma = {
    appSettings: {
      async findMany({ where }) {
        assert.ok(where.key.in.includes('justdial_digital_sms_webhook_url'));
        return [
          { key: 'justdial_digital_sms_webhook_url', value: 'https://provider.example/sms?number=000&sms=Dear+%5Balp%5D%2C+welcome' },
          { key: 'justdial_digital_rcs_webhook_url', value: 'https://provider.example/rcs?number=000&title=Web+Dev' },
          { key: 'justdial_digital_whatsapp_webhook_url', value: 'https://provider.example/waba?number=000&sms=Hi+{name}' }
        ];
      }
    }
  };
  const fetchImpl = async url => {
    requested.push(url);
    return { ok: true, status: 200 };
  };
  const websiteLead = {
    id: 101,
    name: 'Vishnu Shankar',
    phone: '9082390285',
    service: 'Bulk SMS for Election',
    justdialProduct: 'SMS'
  };
  const result = await sendWebsiteLeadWebhookNotifications(prisma, websiteLead, fetchImpl);
  assert.equal(result.length, 3);
  assert.equal(requested.length, 3);
  const smsUrl = new URL(requested[0]);
  assert.equal(smsUrl.searchParams.get('number'), '9082390285');
  assert.equal(smsUrl.searchParams.get('sms'), 'Dear Vishnu Shankar, welcome');
  const rcsUrl = new URL(requested[1]);
  assert.equal(rcsUrl.searchParams.get('number'), '9082390285');
  const wabaUrl = new URL(requested[2]);
  assert.equal(wabaUrl.searchParams.get('number'), '9082390285');
  assert.equal(wabaUrl.searchParams.get('sms'), 'Hi Vishnu Shankar');
});

test('Website leads with invalid phone or missing settings are safely skipped', async () => {
  const prisma = {
    appSettings: {
      async findMany() { return []; }
    }
  };
  const noPhone = await sendWebsiteLeadWebhookNotifications(prisma, { name: 'Test', phone: '' });
  assert.equal(noPhone.length, 0);
  const noSettings = await sendWebsiteLeadWebhookNotifications(prisma, { name: 'Test', phone: '9876543210' });
  assert.equal(noSettings.length, 0);
  const safeWithoutAppSettings = await sendWebsiteLeadWebhookNotifications({}, { name: 'Test', phone: '9876543210' });
  assert.equal(safeWithoutAppSettings.length, 0);
});

test('Facebook leads use their own GPS SMS, RCS and WhatsApp URLs only', async () => {
  const requested = [];
  const prisma = { appSettings: { async findMany({ where }) {
    assert.deepEqual(where.key.in, [
      'facebook_gps_fuel_sms_webhook_url',
      'facebook_gps_fuel_rcs_webhook_url',
      'facebook_gps_fuel_whatsapp_webhook_url'
    ]);
    return where.key.in.map(key => ({ key, value: `https://provider.example/send?channel=${key}&number=000&sms=Hello+%5Balp%5D` }));
  } } };
  const fetchImpl = async url => { requested.push(new URL(url)); return { ok: true, status: 200 }; };
  const result = await sendFacebookLeadWebhookNotifications(prisma,
    { id: 42, name: 'Example Lead', phone: '+919000000001', justdialProduct: 'GPS & Fuel Sensor' }, fetchImpl);
  assert.equal(result.length, 3);
  assert.equal(requested.length, 3);
  assert.ok(requested.every(url => url.searchParams.get('number') === '919000000001'));
  assert.ok(requested.every(url => url.searchParams.get('sms') === 'Hello Example Lead'));
  assert.equal(await sendFacebookLeadWebhookNotifications(prisma,
    { id: 43, phone: '+919000000002', justdialProduct: 'Unclassified' }, fetchImpl).then(rows => rows.length), 0);
  assert.equal(requested.length, 3);
});

test('Facebook URL setup copies existing Justdial URLs once and preserves Facebook edits', async () => {
  const settings = new Map([
    ['justdial_gps_fuel_sms_webhook_url', 'https://provider.example/justdial-sms'],
    ['justdial_gps_fuel_rcs_webhook_url', 'https://provider.example/justdial-rcs'],
    ['justdial_gps_fuel_whatsapp_webhook_url', 'https://provider.example/justdial-waba'],
    ['facebook_gps_fuel_sms_webhook_url', 'https://provider.example/facebook-sms']
  ]);
  const prisma = { appSettings: {
    async findMany({ where }) { return [...settings].filter(([key]) => where.key.in.includes(key)).map(([key, value]) => ({ key, value })); },
    async createMany({ data, skipDuplicates }) {
      assert.equal(skipDuplicates, true);
      for (const row of data) if (!settings.has(row.key)) settings.set(row.key, row.value);
    }
  } };
  await initializeFacebookWebhookSettings(prisma);
  assert.equal(settings.get('facebook_gps_fuel_sms_webhook_url'), 'https://provider.example/facebook-sms');
  assert.equal(settings.get('facebook_gps_fuel_rcs_webhook_url'), 'https://provider.example/justdial-rcs');
  assert.equal(settings.get('facebook_gps_fuel_whatsapp_webhook_url'), 'https://provider.example/justdial-waba');
  settings.set('justdial_gps_fuel_rcs_webhook_url', 'https://provider.example/new-justdial-rcs');
  await initializeFacebookWebhookSettings(prisma);
  assert.equal(settings.get('facebook_gps_fuel_rcs_webhook_url'), 'https://provider.example/justdial-rcs');
});
