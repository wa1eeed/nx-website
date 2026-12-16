# Content engine: blog and social media (owner 6.74)

The panel manages three sections. The Hub decides **when and by which rules**; Claude (or another MCP client)
**researches, writes and designs**; the blog app and Buffer **publish**. There is no AI call in the Hub itself.

| Section | Stream | Page | What one run does |
|---|---|---|---|
| Articles | `blog` | `/admin#/content/blog` | Writes the next planned topic in Arabic and English |
| Articles on social media | `blog_social` | same page, tab النشر في السوشال | Turns the oldest unshared article into one post per channel |
| Social media content | `social` | `/admin#/content/social` | Fills the free posting times of the coming days |

## One run, step by step

1. **Start.** Every minute the Hub checks the times of each section (Riyadh time, UTC+3). A due time creates one
   row in `content_runs` (`slot_key` is unique) and calls the API trigger of one Claude scheduled task with the text
   `NX content run <id>`. شغّل الآن and the MCP tool `run_content_now` do the same outside the schedule.
   A refused start is retried after 1, 3 and 10 minutes when the error is temporary, then reported.
2. **Claim.** Claude calls `claim_content_run`. Exactly one session gets the run, with its work, the rules, the list
   of instructions and the steps.
3. **Read.** `get_content_instructions` returns the live instructions in parts. Submitting is refused until all were read.
4. **Submit.** `submit_blog_article` (both languages saved as drafts in the blog) or `submit_social_posts` (media on
   the NX bucket). `gates.js` checks them and returns plain sentences to fix.
5. **Approve or publish,** by the section's setting. Articles can need approval by category.
6. **Deliver.** Articles get their publish time in the blog. Posts are scheduled in Buffer while its queue has room
   (`queue_limit`, 10 on the free plan); the rest wait in the Hub and go when there is room, or at their exact time.
7. **Report.** `complete_content_run` closes the run. A run that is open at its alert time is closed as `missed` and
   the owner is notified in the panel and by email.

## The Claude task (one for all sections)

At <https://claude.ai/code/routines> create a task with the **API** trigger, the NX Admin Hub and NX Blog connectors,
and this prompt. Put its link and token in الإعدادات of either page.

```
You are the content worker of NX Solutions. The routine-fire-payload block holds "NX content run <id>": use that id.
Call claim_content_run on the NX Admin Hub connector with run_id (leave it out when there is no payload).
If claimed is false, stop. Otherwise follow the returned steps exactly, using the instructions the Hub gives you.
The Hub checks, schedules and publishes; never publish through another connector. Write to the owner in Arabic.
```

A daily **schedule** trigger on the same task is a useful backup: it picks up a run whose start failed, and stops at
once when nothing is waiting. The API trigger is a research preview of Anthropic and may change.

## Data

- `content_streams`: on/off and settings. `content_guides`, `content_guide_versions`: instructions, append-only.
- `content_items`: the plan and the calendar. Articles: planned, in_progress, changes, review, scheduled, published.
  Posts: review, approved, sending, scheduled, published, failed. `origin = import` came from the blog or Buffer.
- The blog is read back every 5 minutes and Buffer every 15, so a change made there shows here.

## Switching over from the older Claude tasks

1. Deploy, then connect Claude, the blog and Buffer.
2. Import the instructions word for word with `propose_content_instructions`; compare the fingerprint and approve.
3. Import the article plan with `add_article_topics`; exclude the articles that must not be shared.
4. Set the section to "ينتظر اعتمادي دائماً" and press the run button. Compare with the current output.
5. Pause the older task of that section, **then** switch the section on. Never run both: content would repeat.
   Keep the older task paused, not deleted, until the section has proven itself.
