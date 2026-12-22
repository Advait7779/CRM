const { notificationGroupForProduct } = require('./justdialProducts');

const WEBHOOK_SETTING_KEYS = [
  'sms_webhook_url',
  'whatsapp_webhook_url',
  'rcs_webhook_url',
  'voice_call_webhook_url'
];
const GPS_RENEWAL_SMS_SETTING_KEY = 'gps_renewal_expired_sms_webhook_url';
const JUSTDIAL_GROUPS = ['cctv', 'gps_fuel', 'digital'];
const JUSTDIAL_CHANNELS = ['sms', 'rcs', 'voice', 'whatsapp'];
const JUSTDIAL_WEBHOOK_SETTING_KEYS = JUSTDIAL_GROUPS.flatMap(group =>
  JUSTDIAL_CHANNELS.map(channel => `justdial_${group}_${channel}_webhook_url`)
);
const FACEBOOK_CHANNELS = ['sms', 'rcs', 'whatsapp'];
const FACEBOOK_WEBHOOK_SETTING_KEYS = JUSTDIAL_GROUPS.flatMap(group =>
  FACEBOOK_CHANNELS.map(channel => `facebook_${group}_${channel}_webhook_url`)
);
const GREETING_OCCASIONS = ['birthday', 'anniversary'];
const GREETING_CHANNELS = ['sms', 'voice'];
const GREETING_SETTING_KEYS = GREETING_OCCASIONS.flatMap(occasion =>
  GREETING_CHANNELS.flatMap(channel => [
    `greeting_${occasion}_${channel}_webhook_url`,
    `greeting_${occasion}_${channel}_preview_text`
  ])
);
const ALL_WEBHOOK_SETTING_KEYS = [...WEBHOOK_SETTING_KEYS, GPS_RENEWAL_SMS_SETTING_KEY,
  ...JUSTDIAL_WEBHOOK_SETTING_KEYS, ...FACEBOOK_WEBHOOK_SETTING_KEYS, ...GREETING_SETTING_KEYS];

async function initializeFacebookWebhookSettings(prisma) {
  const sourceKeys = JUSTDIAL_GROUPS.flatMap(group =>
    FACEBOOK_CHANNELS.map(channel => `justdial_${group}_${channel}_webhook_url`));
  const sourceRows = await prisma.appSettings.findMany({ where: { key: { in: sourceKeys } } });
  if (!sourceRows.length) return;
  const updatedAt = new Date();
  await prisma.appSettings.createMany({
    data: sourceRows.map(row => ({ key: row.key.replace(/^justdial_/, 'facebook_'), value: row.value, updatedAt })),
    skipDuplicates: true
  });
}

function webhookUrlForPhone(template, phone) {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (!digits) throw new Error('A recipient phone number is required.');
  const original = String(template || '').trim();
  const parsed = new URL(original);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Webhook URL must use HTTP or HTTPS.');

  if (original.includes('{phone}')) {
    return original.replaceAll('{phone}', encodeURIComponent(digits));
  }
  if (/[?&](?:number|phone)=/i.test(original)) {
    return original.replace(/([?&](?:number|phone)=)[^&#]*/gi, (_, prefix) => `${prefix}${encodeURIComponent(digits)}`);
  }
  const hashIndex = original.indexOf('#');
  const base = hashIndex < 0 ? original : original.slice(0, hashIndex);
  const hash = hashIndex < 0 ? '' : original.slice(hashIndex);
  return `${base}${base.includes('?') ? '&' : '?'}phone=${encodeURIComponent(digits)}${hash}`;
}

function webhookUrlForName(url, name) {
  const customerName = String(name || '').trim();
  if (!customerName) return url;
  // Replace placeholders only in SMS text, leaving API keys and template IDs untouched.
  return url.replace(/([?&]sms=)([^&#]*)/gi, (_, prefix, message) =>
    prefix + message.replace(/\[alp\]|%5Balp%5D|\{name\}|%7Bname%7D/gi, encodeURIComponent(customerName))
  );
}

async function sendConfiguredUrls(rows, recipientForKey, fetchImpl, name) {
  return Promise.all(rows.filter(row => row.value?.trim()).map(async row => {
    const phone = recipientForKey(row.key);
    if (!phone) return { key: row.key, skipped: true };
    try {
      const url = webhookUrlForName(webhookUrlForPhone(row.value, phone), name);
      const response = await fetchImpl(url, { method: 'GET', signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      console.log(`[Webhook] ${row.key}: HTTP ${response.status}`);
      return { key: row.key, status: response.status, ok: true };
    } catch (error) {
      console.error(`[Webhook] ${row.key} failed:`, error.message);
      return { key: row.key, ok: false, error: error.message };
    }
  }));
}

async function sendSavedWebhookNotifications(prisma, phone, fetchImpl = fetch) {
  if (!String(phone || '').replace(/[^0-9]/g, '')) return [];
  const rows = await prisma.appSettings.findMany({ where: { key: { in: WEBHOOK_SETTING_KEYS } } });
  return sendConfiguredUrls(rows, () => phone, fetchImpl);
}

async function sendJustdialWebhookNotifications(prisma, lead, payload, fetchImpl = fetch) {
  const group = notificationGroupForProduct(lead.justdialProduct);
  if (!group) {
    console.log(`[Webhook] Justdial lead ${lead.id || 'unknown'}: no notifications for unclassified product.`);
    return [];
  }
  const mobile = payload.mobile && payload.dncmobile !== '1' ? payload.mobile : null;
  const landline = payload.phone && payload.dncphone !== '1' ? payload.phone : null;
  if (!mobile && !landline) {
    console.log(`[Webhook] Justdial lead ${lead.id || 'unknown'} (${group}): no eligible phone number.`);
    return [];
  }
  const keys = JUSTDIAL_CHANNELS.map(channel => `justdial_${group}_${channel}_webhook_url`);
  const rows = await prisma.appSettings.findMany({ where: { key: { in: keys } } });
  const configured = new Set(rows.filter(row => row.value?.trim()).map(row => row.key));
  for (const channel of JUSTDIAL_CHANNELS) {
    const key = `justdial_${group}_${channel}_webhook_url`;
    if (!configured.has(key)) console.log(`[Webhook] Justdial lead ${lead.id || 'unknown'}: ${channel} skipped because ${group} URL is not configured.`);
    else if (channel !== 'voice' && !mobile) console.log(`[Webhook] Justdial lead ${lead.id || 'unknown'}: ${channel} skipped because mobile is unavailable or marked DNC.`);
  }
  return sendConfiguredUrls(rows, key => key.includes('_voice_') ? (mobile || landline) : mobile, fetchImpl, lead.name);
}

async function sendWebsiteLeadWebhookNotifications(prisma, lead, fetchImpl = fetch) {
  if (!prisma?.appSettings?.findMany) return [];
  const phone = String(lead?.phone || '').replace(/[^0-9]/g, '');
  if (!phone) {
    console.log(`[Webhook] Website lead ${lead?.id || 'unknown'}: no valid phone number for customer notifications.`);
    return [];
  }
  const group = notificationGroupForProduct(lead?.justdialProduct) || 'digital';
  const keys = JUSTDIAL_CHANNELS.map(channel => `justdial_${group}_${channel}_webhook_url`);
  const rows = await prisma.appSettings.findMany({ where: { key: { in: keys } } });
  const configured = new Set(rows.filter(row => row.value?.trim()).map(row => row.key));
  for (const channel of JUSTDIAL_CHANNELS) {
    const key = `justdial_${group}_${channel}_webhook_url`;
    if (!configured.has(key)) {
      console.log(`[Webhook] Website lead ${lead?.id || 'unknown'}: ${channel} skipped because ${group} URL is not configured.`);
    }
  }
  return sendConfiguredUrls(rows, () => phone, fetchImpl, lead?.name);
}

async function sendFacebookLeadWebhookNotifications(prisma, lead, fetchImpl = fetch) {
  if (!prisma?.appSettings?.findMany) return [];
  const group = notificationGroupForProduct(lead?.justdialProduct);
  if (!group) {
    console.log(`[Webhook] Facebook lead ${lead?.id || 'unknown'}: no matching message group.`);
    return [];
  }
  const phone = String(lead?.phone || '').replace(/[^0-9]/g, '');
  if (!phone) {
    console.log(`[Webhook] Facebook lead ${lead?.id || 'unknown'}: no valid phone number.`);
    return [];
  }
  const keys = FACEBOOK_CHANNELS.map(channel => `facebook_${group}_${channel}_webhook_url`);
  const rows = await prisma.appSettings.findMany({ where: { key: { in: keys } } });
  const configured = new Set(rows.filter(row => row.value?.trim()).map(row => row.key));
  for (const key of keys) {
    if (!configured.has(key)) console.log(`[Webhook] Facebook lead ${lead?.id || 'unknown'}: ${key} is not configured.`);
  }
  return sendConfiguredUrls(rows, () => phone, fetchImpl, lead?.name);
}

module.exports = {
  WEBHOOK_SETTING_KEYS, GPS_RENEWAL_SMS_SETTING_KEY, JUSTDIAL_WEBHOOK_SETTING_KEYS,
  FACEBOOK_WEBHOOK_SETTING_KEYS, GREETING_SETTING_KEYS, ALL_WEBHOOK_SETTING_KEYS,
  webhookUrlForPhone, webhookUrlForName, sendSavedWebhookNotifications, sendJustdialWebhookNotifications,
  sendWebsiteLeadWebhookNotifications, sendFacebookLeadWebhookNotifications, initializeFacebookWebhookSettings
};
