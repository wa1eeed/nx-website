# Landing generation through Claude (MCP and Claude API)

- **MCP (primary):** any assistant (فارس, Claude, ChatGPT, custom) connects to `https://nx.sa/mcp` with its own key from /admin → الذكاء الاصطناعي والربط → اتصالات MCP (owner 6.79). See [MCP_SERVER.md](MCP_SERVER.md).
- **Claude API (from the panel):** the same tab stores an Anthropic API key (encrypted, last 4 shown), model (default `claude-opus-5-5`) and effort.
  - "✦ إنشاء بمساعدة Claude" on the pages screen starts an `ai_jobs` row.
  - The job runs a tool loop over the **same MCP tools** through `handleOne`, scoped to draft-only landing permissions. It cannot publish, confirm payments or touch finance.
  - The owner's landing design guide ([LANDING_DESIGN_GUIDE.md](LANDING_DESIGN_GUIDE.md)) is appended to the system prompt of every job, so the writer always follows the live version; `get_landing_design_guide` is also in its toolset.
  - Output is always a draft page for human review. Steps, usage and errors are stored on the job.
- The backend never calls the AI at runtime for rendering, tracking or calculations (spec rule). The API is used only when an admin asks for content.
- Code: `src/modules/ai/service.js`, migration 011.
