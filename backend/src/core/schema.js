'use strict';
/* Small JSON-Schema subset validator (D-12: no new dependency).
 * Supported: type, enum, const, minLength, maxLength, pattern, minimum, maximum,
 * items, minItems, maxItems, properties, required, additionalProperties (objects
 * are STRICT unless additionalProperties is true), format, default (not applied).
 * The same schemas are published to MCP clients through get_component_schema,
 * so they stay standard JSON Schema. */

const FORMATS = {
  // https URL or site-relative path. Never javascript:, data:, protocol-relative.
  link: (v) => /^\/(?!\/)[^\s<>"']*$/.test(v) || /^#[A-Za-z0-9_-]{1,60}$/.test(v) || isHttps(v),
  https: (v) => isHttps(v),
  // media must come from the NX media CDN, the site's own assets, or an allowlisted host
  media: (v) => /^\/assets\/[^\s<>"']+$/.test(v) || isHttps(v, mediaHosts()),
  email: (v) => /^[^@\s<>"']+@[^@\s<>"']+\.[^@\s<>"']+$/.test(v),
  phone: (v) => /^\+?[0-9]{8,15}$/.test(v),
  slug: (v) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) && v.length <= 80,
  color_token: (v) => /^(brand|brand-2|highlight|sky|gold|ink|canvas|surface|success|danger)$/.test(v),
  date_time: (v) => !Number.isNaN(Date.parse(v)),
};
function mediaHosts() {
  const MU = require('./media-url');
  return [...(process.env.MEDIA_HOSTS || 'media.nx.sa,nx.sa,www.nx.sa').split(',').map(s => s.trim()).filter(Boolean), MU.publicHost()];
}
function isHttps(v, hosts) {
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' || u.username || u.password) return false;
    return hosts ? hosts.includes(u.hostname) : true;
  } catch (_) { return false; }
}

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (Number.isInteger(v)) return 'integer';
  return typeof v;
}

function validate(schema, value, path = '$', errors = []) {
  if (!schema) return errors;
  if (value === undefined) return errors;
  const t = schema.type;
  const vt = typeOf(value);
  if (t) {
    const ok = Array.isArray(t) ? t.some(x => match(x, vt)) : match(t, vt);
    if (!ok) { errors.push(`${path}: expected ${t}, got ${vt}`); return errors; }
  }
  if (schema.const !== undefined && value !== schema.const) errors.push(`${path}: must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: must be one of ${schema.enum.join(', ')}`);
  if (typeof value === 'string') {
    const len = [...value].length;
    if (schema.minLength != null && len < schema.minLength) errors.push(`${path}: shorter than ${schema.minLength}`);
    if (schema.maxLength != null && len > schema.maxLength) errors.push(`${path}: longer than ${schema.maxLength}`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: does not match ${schema.pattern}`);
    if (schema.format && FORMATS[schema.format] && !FORMATS[schema.format](value)) errors.push(`${path}: not a valid ${schema.format}`);
    if (/[<>]/.test(value) && !schema.allowAngle) errors.push(`${path}: HTML is not allowed`);
  }
  if (typeof value === 'number') {
    if (schema.minimum != null && value < schema.minimum) errors.push(`${path}: below ${schema.minimum}`);
    if (schema.maximum != null && value > schema.maximum) errors.push(`${path}: above ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) errors.push(`${path}: needs at least ${schema.minItems} items`);
    if (schema.maxItems != null && value.length > schema.maxItems) errors.push(`${path}: at most ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => validate(schema.items, v, `${path}[${i}]`, errors));
  }
  if (vt === 'object') {
    const props = schema.properties || {};
    for (const r of schema.required || []) {
      if (value[r] === undefined || value[r] === null || value[r] === '') errors.push(`${path}.${r}: required`);
    }
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) validate(props[k], v, `${path}.${k}`, errors);
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') validate(schema.additionalProperties, v, `${path}.${k}`, errors);
      else if (schema.additionalProperties !== true) errors.push(`${path}.${k}: unknown property`);
    }
  }
  return errors;
}
function match(t, vt) {
  if (t === 'number') return vt === 'number' || vt === 'integer';
  return t === vt;
}

module.exports = { validate, FORMATS, isHttps };
