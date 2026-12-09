// `npm run build`: build the pages once without starting the server.
import { build } from './build.js';

const b = build();
console.log(`Built ${b.live} live article(s), ${b.drafts} draft(s), ${b.scheduled} scheduled.`);
