'use strict';
/* Append-only audit trail (Spec §22, §56, §61 I6). Write it inside the same
 * transaction as the change, so a change without its audit row cannot exist. */
async function audit(db, actor, action, { entityType, entityId, before, after, meta } = {}) {
  await db.query(
    `INSERT INTO audit_logs(actor_type, actor_id, actor_label, channel, action, entity_type, entity_id, before, after, meta)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [actor.type, actor.id, actor.label, actor.channel || 'api', action, entityType || null,
      entityId == null ? null : String(entityId), before === undefined ? null : before,
      after === undefined ? null : after, meta || {}]);
}
module.exports = { audit };
