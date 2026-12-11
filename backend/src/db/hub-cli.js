'use strict';
/* Hub admin CLI.
 *   node src/db/hub-cli.js create-user <email> <password> <full name> <role[,role]>
 *   node src/db/hub-cli.js create-token <email> <token name> [scope,scope,...]
 *   node src/db/hub-cli.js approve-knowledge <key>
 * Roles: super_admin, marketing_manager, marketing_editor, sales_agent, finance_manager, finance_viewer, ai_agent. */
const { pool, query } = require('./pool');
const users = require('../core/users');

(async () => {
  const [cmd, ...a] = process.argv.slice(2);
  if (cmd === 'create-user') {
    const [email, password, name, roles] = a;
    const u = await users.createUser({ email, password, full_name: name || email, roles: (roles || 'marketing_editor').split(',') });
    console.log('user', u.id, u.email);
  } else if (cmd === 'create-token') {
    const [email, name, scopes] = a;
    const u = (await query('SELECT id FROM users WHERE lower(email)=lower($1)', [email])).rows[0];
    if (!u) throw new Error('no such user');
    const t = await users.createToken({ userId: u.id, name: name || 'mcp', scopes: scopes ? scopes.split(',') : [] });
    console.log('token (shown once):', t.token);
  } else if (cmd === 'approve-knowledge') {
    const r = await query(`UPDATE knowledge_entries SET status='approved', approved_by='cli', approved_at=now() WHERE key=$1 RETURNING key`, [a[0]]);
    console.log(r.rows[0] ? 'approved' : 'not found');
  } else {
    console.log('usage: create-user | create-token | approve-knowledge');
  }
  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
