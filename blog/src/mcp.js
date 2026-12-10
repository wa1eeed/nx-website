// Stateless MCP over Streamable HTTP (JSON responses), the same pattern as the
// NX Targeting connector: the token travels in the URL path, so connectors in
// Claude and ChatGPT need no OAuth.
import { tools, runTool } from './tools.js';

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'nx-blog', title: 'NX Blog', version: '1.0.0' };

const INSTRUCTIONS = `NX Blog publishes and edits articles on the NX Solutions blog (nx.sa/ar/blog and nx.sa/en/blog).
Before writing, call get_blog_guide and follow it (voice, structure, SEO, accuracy, no em dashes).
New articles are saved as drafts with a private preview link; publish_post once the user approves, or directly when the user's own instructions (such as a scheduled daily run) say to publish.
All media (images, video, PDF) is stored on Cloudflare R2 (media.nx.sa): make covers with render_image.`;

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

async function handleOne(msg) {
  const { id, method, params } = msg || {};
  const notification = id === undefined || id === null;
  try {
    switch (method) {
      case 'initialize': {
        const asked = params?.protocolVersion;
        return ok(id, {
          protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        });
      }
      case 'notifications/initialized':
      case 'notifications/cancelled':
        return null;
      case 'ping':
        return ok(id, {});
      case 'tools/list':
        return ok(id, { tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      case 'tools/call': {
        const name = params?.name;
        try {
          const out = await runTool(name, params?.arguments);
          return ok(id, { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
        } catch (e) {
          console.error(`[mcp] ${name} failed:`, e.message);
          return ok(id, { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true });
        }
      }
      case 'resources/list':
        return ok(id, { resources: [] });
      case 'prompts/list':
        return ok(id, { prompts: [] });
      default:
        return notification ? null : fail(id, -32601, `Method not found: ${method}`);
    }
  } catch (e) {
    return notification ? null : fail(id, -32603, e.message);
  }
}

export async function handleMessage(body) {
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map(handleOne))).filter(Boolean);
    return out.length ? out : null;
  }
  return handleOne(body);
}
