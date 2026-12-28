# Content engine: blog and social media (owner 6.74)

The panel manages three sections. The Hub decides **when and by which rules**; the chosen MCP worker (any assistant, owner 6.79)
**researches, writes and designs**; the blog app and Buffer **publish**. There is no AI call in the Hub itself.

| Section | Stream | Page | What one run does |
|---|---|---|---|
| Articles | `blog` | `/admin#/content/blog` | Writes the next planned topic in Arabic and English |
| Articles on social media | `blog_social` | same page, tab النشر في السوشال | Turns the oldest unshared article into one post per channel |
| Social media content | `social` | `/admin#/content/social` | Fills the free posting times of the coming days |

## One run, step by step

1. **Start.** Every minute the Hub checks the times of each section (Riyadh time, UTC+3). A due time creates one
   row in `content_runs` (`slot_key` is unique). The scheduled worker takes it at its next pass: one scheduled task looks in the Hub
   at fixed times (05:58, 10:58, 18:58, 23:58 Riyadh). The run button and `run_content_now` add a run outside the
   schedule; a chat can take it at once. Publishing times are kept by the Hub and do not depend on the pass times.
   Optional: with a per-connection instant-start trigger link (owner 6.82), the Hub starts the pinned or chosen executor at the exact minute; a refused start is retried
   after 1, 3 and 10 minutes when the error is temporary, then reported.
2. **Claim.** Each assistant registers its pass once with `register_executor_pass` (owner 6.89) and first calls
   `get_executor_status`: mode active claims work, mode standby stops at once and reads nothing, checking again only at
   the standby times (06:00/18:00 Riyadh by default). A platform order in `command` overrides: STOP disables its own
   scheduled pass task immediately until START; START re-enables the usual stored schedule. Changing the pinned executor
   in «المنفّذ والمرور» issues those orders, fires instant-linked assistants at once, and notifies the owner; delivery
   is at the next check-in or through the trigger link, since the Hub cannot reach into a provider account. Then the
   executor calls `claim_content_run`. If a connection is pinned as executor in اتصالات MCP, only that key may claim; otherwise any eligible MCP connection may. Exactly one session gets the run, with its work, the rules, the list
   of instructions and the steps.
3. **Read.** `get_content_instructions` returns the live instructions in parts. Submitting is refused until all were read.
4. **Submit.** `submit_blog_article` (both languages saved as drafts in the blog) or `submit_social_posts` (media on
   the NX bucket). `gates.js` checks them and returns plain sentences to fix.
5. **Approve or publish,** by the section's setting. Articles can need approval by category.
6. **Deliver.** Articles get their publish time in the blog. Posts are scheduled in Buffer while its queue has room
   (`queue_limit`, 10 on the free plan); the rest wait in the Hub and go when there is room, or at their exact time.
   Every NX link in a post is UTM-tagged server-side at submission (owner 6.98; convention in
   [TRACKING_ENGINE.md](TRACKING_ENGINE.md)), so the executor writes clean links and attribution
   never depends on it; delivery re-tags idempotently for posts approved before tagging.
7. **Report.** `complete_content_run` closes the run. A run that is open at its alert time is closed as `missed` and
   the owner is notified in the panel and by email.

## The scheduled worker task (one for all sections, any assistant)

A scheduled task in the chosen assistant with the NX Admin Hub and NX Blog connectors, the schedule `CRON_TZ=Asia/Riyadh 58 5,10,18,23 * * *`
and this prompt (the panel shows it with a copy button). In Claude it can be created from any chat.

```
You are a content worker of NX Solutions. Register your pass once with register_executor_pass. At every pass FIRST call get_executor_status: command STOP disables your scheduled pass task immediately until START, START resumes your stored schedule, mode standby stops at once. Only in mode active call claim_content_run. If this session started with a
routine-fire-payload block holding "NX content run <id>", pass that number as run_id.
If claimed is false, stop. Otherwise follow the returned steps exactly, using the instructions the Hub gives you.
After complete_content_run, call claim_content_run again, and stop when claimed is false.
The Hub checks, schedules and publishes; never publish through another connector. Write to the owner in Arabic.
```

The pass times in اتصالات MCP tell the Hub when to expect the worker; keep them equal to the task's schedule. If the task is
deleted or fails, the Hub reports the unfinished run.

**Executor scope (owner 6.97).** The executor is only the assistant that runs
scheduled content work: blog articles, article sharing, social posts, and
owner create-now requests (including landing-page requests). It is not
platform control: pinning grants no access to settings, users or keys,
finances, or data changes beyond the assistant's own MCP connection
permission bundle, which remains its actual powers. Pinning decides only who
receives scheduled work. Both executor cards state this in one shared
«يشمل» / «لا يشمل» (includes / does not include) block.

**Where the executor is managed (owner 6.96).** The «المنفّذ والمرور» (Executor and passes) management card stays in the
MCP connections tab, deliberately: the executor is itself an MCP connection (key, permission bundle, instant-start
link, STOP/START orders, pass registry), and it governs all scheduled work — blog, article sharing, social,
commands and landing-page requests — not blog/social alone. The «المدونة والسوشال ميديا» (Blog and social media)
tab carries a summary card naming the current pinned executor (or any-eligible), its pass times and any pending
platform orders, with a button back to the MCP tab for management. One management surface, discoverable from both.

**Optional, immediate start:** at <https://claude.ai/code/routines> add an **API** trigger to the task and put its link
and token in الإعدادات. It is a research preview of Anthropic and may change; everything works without it.

## Commands page (owner 6.75)

`/admin#/commands` sends one request. It becomes a run in the stream `command` (no schedule, up to 20 waiting), so the
claim, the checks, the approval rules, the alert and the log are the ones above.

| Kind | Permission | What happens |
|---|---|---|
| `article` | `content.write` | The topic belongs to the request from the start, so the daily run never takes it. Goes live when it passes, or at the chosen time |
| `social` | `content.write` | Exactly one post per chosen channel, with a picture or a video when asked. The Hub sets the time, or uses the chosen one |
| `share` | `content.write` | Shares the chosen article, also when it was shared before |
| `edit` | `content.write` | From the article editor: Claude returns a proposal for one article; a person accepts it |
| `free` | `commands.send` (system manager only by default) | Any work the MCP agent may do; the answer is the report. New content stays a draft, and nothing is published, deleted or changed unless the request says so |

- Posts of a request go out even when the section is switched off: a person asked for that one post.
- A category that always waits for approval, and the section's review mode, apply to requests too.
- A request is sent only by a signed-in person. It starts at the next pass, at once with a start link, or from any connected
  chat with the line behind «ابدأه الآن»; whoever claims it first is the only one to do it.
- A cancelled or failed article request is not added to the plan; «أعد الطلب» sends it again.

## Social topic plan (owner 6.77 part 3)

- A planned social topic is a `content_items` row: stream `social`, kind `post`, status `planned`, title = the idea,
  `planned_for` = its day (or none), and `data` holds `planned_topic`, `channels` (empty = any channel), `pillar` and
  `angle`. The `channel` column is set only when exactly one channel is chosen. No migration was needed, and a planned
  topic is never delivered to Buffer: it has no text and no publish time, and editing refuses both.
- Add with `POST /content/social-topics` or MCP `add_social_topics` (`content.write`), edit with
  `PATCH /content/items/:id` (title, `planned_for`, `channels`, `pillar`, `angle`), delete with the usual cancel.
  A duplicate title inside the plan is refused. The social page shows «خطة مواضيع السوشال»; the calendar shows dated
  topics on their day (no `expected_at`) and undated or overdue ones in `loose` («مواضيع بلا موعد»).
- The daily social claim carries `work.planned_topics`: topics due up to the horizon day, plus undated ones, oldest
  first (at most 40). The run steps tell the executor to make a fitting planned topic before inventing a new one and to
  send its id as `topic_id` in `submit_social_posts`; the Hub then takes the topic out of the plan
  (`cancelled` with `data.used_at`, `used_in_run`, `used_for_items`) and stores `data.topic_id` on the post. A
  `topic_id` that is not a planned topic refuses the whole submission. Command-page social requests do not take topics.
- The live `social-playbook` and `social-run` texts are the owner's; naming the plan inside them goes through
  `propose_content_instructions` and his approval, as usual.

## Calendar and countdowns (owner 6.77, 6.78)

- `GET /content/calendar?from&to` (45 days at most, Riyadh days): items with their `day`, `expected_at` for a planned article
  (its day at the daily publishing time), `free` posting times, and `loose` topics without a day or whose day passed.
- Moving uses `PATCH /content/items/:id`: `planned_for` for a topic, `publish_at` for anything with a time. A scheduled item is
  moved in the blog or Buffer too. Published items do not move. The page asks before two posts of a channel come close.
- `GET /content/next`: for each section and channel `state` (`scheduled`, `expected` from the schedule, `empty`, `off`), the time,
  the one before it (the ring's start), the item, plus `pulse`: 28 days, the streak, the last 7 days.

## Article editor (owner 6.77)

`content/articles.js` is the only door; the blog app stays the only store and keeps the version before every save.

| Action | Route (`/api/hub/content/articles`) | Permission |
|---|---|---|
| Read | `GET /:slug` | `content.read` |
| New article (draft) | `POST /` | `content.write` |
| Save one language | `PUT /:slug/:lang` with `base` | `content.write`; `content.approve` when it is published or scheduled |
| Preview unsaved text | `POST /:slug/:lang/preview` | `content.write` |
| Publish, schedule, withdraw | `POST /:slug/publish`, `/withdraw` | `content.approve` |
| Previous versions | `GET /:slug/:lang/versions[/:version]` | `content.read` |
| Decide on Claude's proposal | `POST /:slug/proposals/:run/decide` | `content.write` |

- `base` names the text the save started from; if the article changed meanwhile the save is refused (409), never merged.
- While the executor writes an article (`in_progress`) it cannot be edited. A person's draft waits as `review` with `manual`.
- A request of kind `edit` gives Claude the article and takes back a proposal (`content_runs.result`). Nothing changes on the
  blog until a person accepts it in the editor and saves.
- Publishing needs a description, summary, cover and text. The readiness score is advice and does not block a person.
- The editor splits Markdown into blocks; only a touched block is written again, and a block it cannot show exactly is
  edited as text. Unsaved work is kept in the browser until it is saved or dismissed.
- Preview and reading a previous version need the blog app of the same release.

## Connection page (owner 6.75)

`/admin#/ai` (needs `content.manage`; the Claude API tab `settings.manage`, creating keys `users.manage`). The state comes
from `GET /api/hub/content/status`: the key and its last use, the last pass (`content_worker`, written each time a client
asks for waiting work; late by more than 45 minutes shows a warning), the blog, Buffer and its channels, the
instructions, the storage and Claude API. Secrets are never part of it.

## Blog connector keys per assistant (owner 6.80)

The blog card in «المدونة والسوشال ميديا» (Blog and social media; Buffer is the social publishing tool inside that tab, not a section of its own) manages who may use the blog MCP connector (`blog.nx.sa/mcp`):

- **Claude's key** is the first row of the assistant-keys table: the blog app's env `MCP_TOKEN`, sealed
  in the Hub as `content_connections.blog.token`, with save/test/reveal on its row and no revocation.
  It is accepted by the blog directly, in the URL path or as a Bearer header, and never depends on the Hub.
- **Assistant keys** (`nxb_…`) are created from «إضافة مفتاح مساعد آخر» for Muse, Claude, ChatGPT or a custom
  assistant, shown once (full connector link and key alone), with optional expiry and per-key revocation.
  Only the SHA-256 hash is stored, in table `blog_keys` (migration 031), with creation and last-use stamps.
- The blog verifies an assistant key with `POST /api/hub/content/blog-key/verify`, authenticating itself with
  its env token; the Hub answers `{ok, name, client_type}` and stamps `last_used_at`. Positive answers are
  cached in the blog for 60 seconds; any Hub error fails closed, so a revoked key stops within a minute.
- Creating, listing and revoking keys needs `content.manage` and a signed-in person; every change is audited
  (`blog_key.create` / `blog_key.revoke`). No MCP tool can touch these keys.

## Data

- `content_streams`: on/off and settings. `content_guides`, `content_guide_versions`: instructions, append-only.
- `content_items`: the plan and the calendar. Articles: planned, in_progress, changes, review, scheduled, published.
  Posts: planned (social topics only), review, approved, sending, scheduled, published, failed. `origin = import` came from the blog or Buffer.
- The blog is read back every 5 minutes. Buffer is read back at the owner's sync times
  (default 08:00, 14:00, 19:30, 23:40 Asia/Riyadh), so a change made there shows here at the
  next sync, or at once with a manual sync.

## Buffer sync settings and the API quota guard (owner 6.178)

Buffer's free plan has two separate limits: 10 queued posts per channel, and 3,000 API calls
per rolling 30 days shared by every key and integration on the account. Reading Buffer back
every 15 minutes with two calls each needed 5,760 calls a month and exhausted the quota, so
the Buffer card («الذكاء الاصطناعي والربط» → «المدونة والسوشال ميديا», and the social settings
tab) carries sync settings, stored in `content_connections.buffer.sync`:

- **Automatic sync on/off** (default on) and **daily sync times** in Asia/Riyadh (default
  08:00, 14:00, 19:30, 23:40 — after the morning, midday, evening and night post clusters;
  1–12 times, deduplicated and sorted). Each sync is one combined query for every status
  (scheduled, sending, error, sent) due from 14 days ago onward; a due-date start in the past
  includes future scheduled posts, so the queue is still read whole. The card shows the
  estimate: times × 30 calls a month (120 by default). After a restart or a long pause at
  most one catch-up sync runs — the latest passed slot only, never a burst.
- **Monthly API budget for automatic sync** (default 2,400 of Buffer's 3,000). Every Buffer
  network call the Hub makes — GraphQL and file uploads alike — is counted in per-day
  (Riyadh) buckets in the `buffer_api_usage` settings key, pruned to the rolling 30 days.
  When the Hub's counted calls reach the budget, automatic sync pauses and the card says why;
  publishing and manual sync continue. The counter is the Hub's own calls only; other
  integrations on the same Buffer account share Buffer's 3,000 but are not counted here.
- **Pause after a limit answer** (default 12 hours, 1–72). A 429 (or a limit error) from any
  Buffer call opens a circuit breaker: automatic sync stays paused for the whole pause —
  delivery holds approved posts without failing them, and a post whose time passed during
  the pause still goes out when it ends. The owner's explicit manual sync or connection test
  may probe once through the pause; a successful probe closes the breaker, another limit
  answer restarts the pause. An essential sync (a send whose answer was lost, a share-now
  confirmation) runs even over the monthly budget but waits out a pause.
- **Publish probe during the pause** («تجربة النشر أثناء الإيقاف كل», default every 1 hour,
  0–12; 0 is off — a full pause as before; owner 6.179). While the pause is active, delivery
  may attempt at most one waiting approved post per probe interval through the normal
  delivery path (file upload and post creation as needed, counted like any other call); the
  first probe runs one interval after the pause started, never immediately, and only when a
  post is actually waiting and otherwise deliverable (channel enabled, stream on, not
  expired, queue room or due now) — with no waiting post there are zero probe calls. A
  successful probe clears the pause and normal delivery resumes at once; another 429 renews
  the sync pause and the next probe waits another interval. A probe that fails for a
  non-limit reason follows the existing fail handling and that post is not probe-retried
  every interval. A probe never triggers an extra sync; the essential-sync rules for an
  ambiguous send are unchanged. Probe state (last attempt, non-limit failures) lives in the
  same `buffer_api_usage` settings key; no migration.
- The card shows the Hub's counted calls for the last 30 days, the last successful sync, and
  while paused the sync paused-until time and the next publish-probe time when probes are
  enabled. Posts already scheduled inside Buffer publish from Buffer itself during a pause;
  only the Hub's calls to Buffer stop.

## Switching over from the older Claude tasks

1. Deploy, connect the blog and Buffer, and give the Claude task its schedule.
2. Import the instructions word for word with `propose_content_instructions`; compare the fingerprint and approve.
3. Import the article plan with `add_article_topics`; exclude the articles that must not be shared.
4. Set the section to "ينتظر اعتمادي دائماً" and press the run button. Compare with the current output.
5. Pause the older task of that section, **then** switch the section on. Never run both: content would repeat.
   Keep the older task paused, not deleted, until the section has proven itself.
