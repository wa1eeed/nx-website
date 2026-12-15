'use strict';
/* Dynamic forms (Spec §45). A form is a versioned list of typed fields that pages
 * reference by key (lead_form section). Validation happens here, server-side, for
 * every submission; the page only renders what this module describes. */
const { query, tx } = require('../../db/pool');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { validate, FORMATS } = require('../../core/schema');
const { HttpError } = require('../../lib/http');

const fail = (s, m, c) => { throw new HttpError(s, m, c); };
const TYPES = ['text', 'email', 'phone', 'number', 'select', 'multi_select', 'checkbox', 'radio', 'textarea', 'consent'];
// Field keys that fill the lead record directly (§44 contact details).
const LEAD_KEYS = ['name', 'email', 'phone', 'company', 'message', 'interest'];

const T = (max, min = 1) => ({ type: 'string', minLength: min, maxLength: max });
const OPTION = { type: 'object', required: ['value', 'label'], properties: { value: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,60}$' }, label: T(120) } };
const FIELD = {
  type: 'object', required: ['key', 'type', 'label'],
  properties: {
    key: { type: 'string', pattern: '^[a-z][a-z0-9_]{0,39}$', description: 'Use name, email, phone, company, message, interest to fill the lead record; any other key is kept with the submission.' },
    type: { type: 'string', enum: TYPES },
    label: T(160),
    placeholder: T(120),
    help: T(240),
    required: { type: 'boolean' },
    options: { type: 'array', maxItems: 30, items: OPTION, description: 'For select, multi_select, radio.' },
    min: { type: 'number' }, max: { type: 'number' },
    max_length: { type: 'integer', minimum: 1, maximum: 4000 },
    width: { type: 'string', enum: ['full', 'half'] },
    show_if: { type: 'object', required: ['field', 'equals'], properties: { field: { type: 'string', pattern: '^[a-z][a-z0-9_]{0,39}$' }, equals: T(60) }, description: 'Conditional logic: show (and require) only when another field equals a value.' },
    consent_text: T(600, 10),
  },
};
const SETTINGS = {
  type: 'object',
  properties: {
    submit_label: T(40, 2),
    success_message: T(300, 5),
    success_title: { ...T(80, 2), description: 'Title of the success confirmation (default: "تم استلام طلبك" / "Request received").' },
    thank_you_path: { type: 'string', format: 'link', maxLength: 300, description: 'Site path of a thank-you page (optional).' },
    interest: T(160, 2),
    notify_emails: { type: 'array', maxItems: 10, items: { type: 'string', format: 'email' } },
  },
};
const FORM = { type: 'object', required: ['fields'], properties: { fields: { type: 'array', minItems: 1, maxItems: 30, items: FIELD }, settings: SETTINGS } };

function checkDefinition(fields, settings = {}) {
  const errs = validate(FORM, { fields, settings }, '$');
  if (errs.length) fail(400, 'Invalid form: ' + errs.slice(0, 6).join('; '), 'invalid_form');
  const keys = new Set();
  for (const f of fields) {
    if (keys.has(f.key)) fail(400, `duplicate field key ${f.key}`, 'invalid_form');
    keys.add(f.key);
    if (['select', 'multi_select', 'radio'].includes(f.type) && !(f.options && f.options.length)) fail(400, `${f.key}: options required`, 'invalid_form');
    if (f.type === 'consent' && !f.consent_text) fail(400, `${f.key}: consent_text required`, 'invalid_form');
    if (f.key === 'email' && f.type !== 'email') fail(400, 'the email field must have type email', 'invalid_form');
    if (f.key === 'phone' && f.type !== 'phone') fail(400, 'the phone field must have type phone', 'invalid_form');
  }
  for (const f of fields) if (f.show_if && !keys.has(f.show_if.field)) fail(400, `${f.key}: show_if refers to unknown field ${f.show_if.field}`, 'invalid_form');
  if (!fields.some(f => (f.key === 'email' || f.key === 'phone') && f.required)) fail(400, 'a lead form needs a required email or phone field', 'invalid_form');
}

const present = (f) => ({ id: Number(f.id), key: f.key, name: f.name, lang: f.lang, fields: f.fields, settings: f.settings, status: f.status, version: f.version, updated_at: f.updated_at,
  ...(f.submissions != null ? { submissions: Number(f.submissions) } : {}) });

// The main site's shared form is not a landing page form, so the landing form standard does not apply to it.
const SITE_FORM_KEY = 'site-request';
// Landing page form standard (owner 6.61), kept in the landing design guide. Returns { ok, issues } or null for the site form.
async function landingStandard(form) {
  if (!form || form.key === SITE_FORM_KEY) return null;
  const G = require('../guide/service');
  const issues = await G.formIssues(form);
  return { ok: !issues.length, issues, issues_ar: issues.length ? await G.formIssues(form, 'ar') : [] };
}
/** Refuse a form that misses the standard (MCP create/update, attach to a landing page). */
async function assertLandingStandard(form) {
  const st = await landingStandard(form);
  if (st && !st.ok) {
    const e = new HttpError(422, `This form does not meet the NX request form standard (landing design guide, section «نموذج الطلب أو الحجز»): ${st.issues.join('; ')}.`, 'form_standard');
    e.details = { issues: st.issues };
    throw e;
  }
}
async function listForms(actor) {
  requirePerm(actor, 'forms.read');
  const { rows } = await query(`SELECT f.*, (SELECT count(*) FROM form_submissions s WHERE s.form_id=f.id AND NOT s.is_spam) AS submissions FROM forms f ORDER BY f.updated_at DESC`);
  const items = [];
  for (const r of rows) { const p = present(r); const st = await landingStandard(p); items.push(st ? { ...p, landing_standard: st } : p); }
  return { items, field_types: TYPES, lead_keys: LEAD_KEYS, field_schema: FIELD, settings_schema: SETTINGS };
}
async function getForm(actor, key) {
  requirePerm(actor, 'forms.read');
  const f = (await query('SELECT * FROM forms WHERE key=$1 OR id::text=$1', [String(key)])).rows[0];
  if (!f) fail(404, 'form not found', 'not_found');
  const p = present(f); const st = await landingStandard(p);
  return st ? { ...p, landing_standard: st } : p;
}
async function saveForm(actor, input = {}) {
  requirePerm(actor, 'forms.write');
  const { key, name, lang = 'ar', fields, settings = {} } = input;
  if (!FORMATS.slug(key || '')) fail(400, 'key must be lowercase-hyphenated, e.g. demo-request', 'bad_request');
  if (!name) fail(400, 'name is required', 'bad_request');
  if (!['ar', 'en'].includes(lang)) fail(400, 'lang must be ar or en', 'bad_request');
  checkDefinition(fields, settings);
  const { bumpCache } = require('../landing/service');
  return tx(async (db) => {
    const before = (await db.query('SELECT * FROM forms WHERE key=$1 FOR UPDATE', [key])).rows[0];
    if (before && input.expected_version != null && Number(input.expected_version) !== before.version) fail(409, `version conflict: form is at version ${before.version}`, 'version_conflict');
    const { rows } = await db.query(`INSERT INTO forms(key, name, lang, fields, settings, created_by) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (key) DO UPDATE SET name=$2, lang=$3, fields=$4, settings=$5, status='active', version=forms.version+1, updated_at=now() RETURNING *`,
    [key, String(name).slice(0, 120), lang, JSON.stringify(fields), settings, actor.label]);
    await audit(db, actor, before ? 'form.update' : 'form.create', { entityType: 'form', entityId: rows[0].id, before: before ? { fields: before.fields, settings: before.settings } : null, after: { fields, settings } });
    bumpCache();
    return present(rows[0]);
  });
}
async function archiveForm(actor, key) {
  requirePerm(actor, 'forms.write');
  const { bumpCache } = require('../landing/service');
  return tx(async (db) => {
    const { rows } = await db.query(`UPDATE forms SET status='archived', updated_at=now() WHERE key=$1 RETURNING *`, [key]);
    if (!rows[0]) fail(404, 'form not found', 'not_found');
    await audit(db, actor, 'form.archive', { entityType: 'form', entityId: rows[0].id });
    bumpCache();
    return present(rows[0]);
  });
}

const visible = (f, data) => !f.show_if || String(data[f.show_if.field] ?? '') === f.show_if.equals;
const str = (v) => (Array.isArray(v) ? v[0] : v) == null ? '' : String(Array.isArray(v) ? v[0] : v).trim();
/** Validate a submission against a form. Returns { data, consent, errors{key:msg} }. */
function validateSubmission(form, raw = {}) {
  const data = {}; const consent = {}; const errors = {};
  const msg = form.lang === 'en'
    ? { req: 'Required', email: 'Enter a valid email', phone: 'Enter a valid phone number', num: 'Enter a number', opt: 'Choose a valid option', long: 'Too long', consent: 'Please accept to continue' }
    : { req: 'هذا الحقل مطلوب', email: 'أدخل بريدا إلكترونيا صحيحا', phone: 'أدخل رقم جوال صحيحا', num: 'أدخل رقما', opt: 'اختر خيارا صحيحا', long: 'النص طويل', consent: 'يلزم الموافقة للمتابعة' };
  const firstPass = {};
  for (const f of form.fields) firstPass[f.key] = str(raw[f.key]);
  for (const f of form.fields) {
    if (!visible(f, firstPass)) continue;
    const v = raw[f.key];
    if (f.type === 'checkbox' || f.type === 'consent') {
      const on = v === true || ['on', 'true', '1', 'yes'].includes(str(v).toLowerCase());
      if (f.required && !on) { errors[f.key] = f.type === 'consent' ? msg.consent : msg.req; continue; }
      if (f.type === 'consent') { if (on) consent[f.key] = { text: f.consent_text, at: new Date().toISOString() }; } else data[f.key] = on;
      continue;
    }
    if (f.type === 'multi_select') {
      const arr = (Array.isArray(v) ? v : v == null || v === '' ? [] : String(v).split(',')).map(x => String(x).trim()).filter(Boolean);
      if (f.required && !arr.length) { errors[f.key] = msg.req; continue; }
      if (arr.some(x => !f.options.some(o => o.value === x))) { errors[f.key] = msg.opt; continue; }
      if (arr.length) data[f.key] = arr;
      continue;
    }
    let s = str(v);
    if (!s) { if (f.required) errors[f.key] = msg.req; continue; }
    if (/[<>]/.test(s)) s = s.replace(/[<>]/g, '');
    const max = f.max_length || (f.type === 'textarea' ? 2000 : 200);
    if ([...s].length > max) { errors[f.key] = msg.long; continue; }
    if (f.type === 'email') { s = s.toLowerCase(); if (!FORMATS.email(s) || s.length > 160) { errors[f.key] = msg.email; continue; } }
    if (f.type === 'phone') {
      let p = s.replace(/[\s()-]/g, '').replace(/^00/, '+');
      if (/^05\d{8}$/.test(p)) p = '+966' + p.slice(1);           // Saudi mobile, local format
      else if (/^5\d{8}$/.test(p)) p = '+966' + p;                // typed after the form's fixed +966 prefix
      if (!FORMATS.phone(p)) { errors[f.key] = msg.phone; continue; }
      s = p;
    }
    if (f.type === 'number') {
      const n = Number(s);
      if (!Number.isFinite(n) || (f.min != null && n < f.min) || (f.max != null && n > f.max)) { errors[f.key] = msg.num; continue; }
      data[f.key] = n; continue;
    }
    if ((f.type === 'select' || f.type === 'radio') && !f.options.some(o => o.value === s)) { errors[f.key] = msg.opt; continue; }
    data[f.key] = s;
  }
  return { data, consent, errors };
}

async function formsByKeys(db, keys) {
  if (!keys.length) return new Map();
  const { rows } = await db.query(`SELECT * FROM forms WHERE key = ANY($1)`, [keys]);
  return new Map(rows.map(r => [r.key, r]));
}

module.exports = { TYPES, LEAD_KEYS, FIELD, SETTINGS, SITE_FORM_KEY, landingStandard, assertLandingStandard, listForms, getForm, saveForm, archiveForm, validateSubmission, formsByKeys, checkDefinition };
