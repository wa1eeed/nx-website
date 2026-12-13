'use strict';
/* Visitor country and city from the IP address, looked up in a local database (fast-geoip,
 * bundled MaxMind GeoLite data). No external call and no AI at runtime. Used only to pre-select
 * the country and dialling code on the affiliate sign-up form; the applicant can change both.
 * The IP is not stored by this lookup. */
const geoip = require('fast-geoip');
const { getCountries, getCountryCallingCode } = require('libphonenumber-js/max');

const PRIVATE = /^(10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|::1$|fc|fd|fe80:)/i;
async function geoOf(ip) {
  const a = String(ip || '').replace(/^::ffff:/, '');
  if (!a || PRIVATE.test(a)) return null;
  try {
    const r = await geoip.lookup(a);
    return r && r.country ? { country: r.country, city: r.city || null } : null;
  } catch (_) { return null; }
}
// Every country with its international dialling code, e.g. { iso: 'SA', dial: '966' }.
const COUNTRIES = getCountries().map(iso => ({ iso, dial: getCountryCallingCode(iso) }));
const isCountry = (iso) => COUNTRIES.some(c => c.iso === iso);

module.exports = { geoOf, COUNTRIES, isCountry };
