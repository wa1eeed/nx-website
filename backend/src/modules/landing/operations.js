'use strict';
/* Batch edit operations on a landing document (Spec §22: several updates in one
 * MCP call). Pure functions: they return a new document or throw a 400. */
const { HttpError } = require('../../lib/http');
const { clone } = require('../../core/util');

const bad = (m) => { throw new HttpError(400, m, 'bad_request'); };
const DOC_KEYS = ['summary', 'design', 'strategy', 'seo', 'social', 'card', 'conversion', 'affiliate'];

function mergeObj(a, b) {
  const out = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) {
    if (v === null) delete out[k];
    else out[k] = v;
  }
  return out;
}

function applyOperations(doc, ops) {
  if (!Array.isArray(ops)) bad('operations must be an array');
  if (ops.length > 50) bad('at most 50 operations per call');
  const d = clone(doc);
  d.sections = d.sections || [];
  const idx = (id) => {
    const i = d.sections.findIndex(s => s.id === id);
    if (i < 0) bad(`section "${id}" not found`);
    return i;
  };
  ops.forEach((op, n) => {
    if (!op || typeof op.op !== 'string') bad(`operations[${n}].op is required`);
    switch (op.op) {
      case 'add_section': {
        const s = op.section;
        if (!s || !s.id || !s.type) bad(`operations[${n}].section needs id, type, props`);
        if (d.sections.some(x => x.id === s.id)) bad(`section id "${s.id}" already exists`);
        let at = d.sections.length;
        if (op.after) at = idx(op.after) + 1;
        else if (op.before) at = idx(op.before);
        else if (Number.isInteger(op.position)) at = Math.max(0, Math.min(op.position, d.sections.length));
        d.sections.splice(at, 0, { props: {}, ...s });
        break;
      }
      case 'update_section': {
        const i = idx(op.id);
        const s = d.sections[i];
        if (op.props) s.props = op.replace_props ? op.props : mergeObj(s.props, op.props);
        if (op.variant !== undefined) s.variant = op.variant;
        if (op.purpose !== undefined) s.purpose = op.purpose;
        if (op.style !== undefined) s.style = mergeObj(s.style, op.style);
        if (op.new_id) { if (d.sections.some(x => x.id === op.new_id)) bad(`section id "${op.new_id}" already exists`); s.id = op.new_id; }
        break;
      }
      case 'remove_section': d.sections.splice(idx(op.id), 1); break;
      case 'move_section': {
        const [s] = d.sections.splice(idx(op.id), 1);
        let at = d.sections.length;
        if (op.after) at = idx(op.after) + 1;
        else if (op.before) at = idx(op.before);
        else if (Number.isInteger(op.position)) at = Math.max(0, Math.min(op.position, d.sections.length));
        d.sections.splice(at, 0, s);
        break;
      }
      case 'reorder_sections': {
        const order = op.order;
        if (!Array.isArray(order) || order.length !== d.sections.length || new Set(order).size !== order.length
          || !order.every(id => d.sections.some(s => s.id === id))) bad('reorder_sections.order must list every section id exactly once');
        d.sections = order.map(id => d.sections.find(s => s.id === id));
        break;
      }
      case 'set': {
        if (!DOC_KEYS.includes(op.key)) bad(`set.key must be one of ${DOC_KEYS.join(', ')}`);
        if (op.key === 'summary') d.summary = op.value;
        else d[op.key] = op.replace ? op.value : mergeObj(d[op.key], op.value);
        break;
      }
      default: bad(`unknown op "${op.op}"`);
    }
  });
  return d;
}

module.exports = { applyOperations, DOC_KEYS };
