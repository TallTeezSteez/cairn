# Cairn: rules for coding agents

Cairn is a bookmark manager and read-it-later app. A web app:
Vite + React + TypeScript for the screens, Vercel functions in `api/`, Neon Postgres for the data. Free plans only.

## The owner
The owner isn't a developer. Plain words, keep it short, give a clear pick. Open the pull request, wait for the check, and merge
once it passes. Ask before deleting, moving or overwriting anything outside the change. Database changes wait for the owner's "go".

## Rules that don't bend
1. **A saved bookmark is never lost.** Deleting is soft (`deleted_at`, the Trash). No code path removes rows without
   the owner asking for it. Imports and saves never overwrite what was typed (title, note, tags are merged, not replaced).
2. **One user, everything behind the login.** Every `api/` file calls `requireUser(req)` first, except `api/auth.ts`.
3. **Saved pages are other people's content.** Fetch only through `api/_lib/page.ts` (http/https only, no private
   addresses, time and size caps). Article text is stored as markdown and never run as code.
4. **Free plans only.** Vercel Hobby: at most 12 function files in `api/` (files and folders starting with `_` don't
   count), one scheduled job a day. Neon Free: 1 GB. Don't add a paid service.
5. **One look across all the apps.** `theme/` is a copy of the shared theme (master: the
   `theme/` folder in the `app-team` repo). Never write a color, corner or shadow by hand; use the variables. `src/styles/app.css` is only Cairn's own
   parts. Clean look is on (`data-clean="on"`), glass is off. Settings follows `theme/SETTINGS.md`.
6. **Plain words in every label and message.** Errors say what happened and what to do, never a code.
7. **No secrets or personal details in the repo.** `CAIRN_SECRET` and `DATABASE_URL` live in Vercel. The repo is public: write "the owner", never a name.

## Map
- `shared/` — used by both sides. `types.ts` (Item, Collection, Highlight, ImportRow), `url.ts` (`normalizeUrl`,
  `urlKey` = what makes two spellings of a page the same bookmark), `raindrop.ts` (reads Raindrop's CSV / HTML backup).
- `api/_lib/` — `db.ts` (the `sql` tag over Neon; `useDb()` swaps in a local one; `ready()` makes the tables, version in
  `settings.schema`: bump `SCHEMA` and add to `TABLES` to change the database), `http.ts` (answers, body size caps,
  try-limits, `sameOrigin`), `auth.ts` (scrypt password, signed 90-day cookie `cairn_s`, `requireUser`), `page.ts`
  (fetch + Defuddle clean), `items.ts` (save, change, search index, collection paths).
- `api/auth.ts` (status, first start, sign in / out, change password) · `api/sync.ts` (everything, or what changed since;
  `?trash=1`; always hands back `orders`) · `api/items.ts` (save, refetch, one item with text, search, change many,
  `action: 'order'`) · `api/collections.ts` · `api/import.ts` · `api/icon.ts` (a site's icon: its own
  `/apple-touch-icon.png`, else Google's icon lookup at 128 px, else its `/favicon.ico`; fetched on the server so the lookup
  never sees the user's browser; only PNG / JPEG / GIF / WebP / ICO by their first bytes, never SVG). That makes 6 of the 12
  function files the free plan allows.
- **My order** (hand-picked order): one list of item ids per list, kept in the `settings` row `orders` (no table of its own).
  Lists are named by `routeKey()` in `src/lib/filter.ts` (`favorites`, `inbox`, `c:<collection id>`, `tag:<tag>`; checked by
  `ORDER_KEY` in `shared/url.ts`). Each list also remembers its own sort on the device (`prefs.sortBy`). Anything not placed
  yet sits on top, newest first. Dragging or the Move items in the menu save the whole list's order as it then stands.
- `src/lib/` — `api.ts` (fetch wrapper; a 401 sends the app to the sign-in screen), `store.ts` (the data on this device,
  sync, changes that show at once and undo on failure), `filter.ts` (pure: what the list shows, counts, the collection
  tree), `prefs.ts` (device settings in localStorage `cairn-settings-v1`, themes).
- `src/ui/` — `Login.tsx` (not hooked up / first start / sign in), `Sidebar.tsx`, `Library.tsx` (the box, the three
  views, card sizes S / M / L, sort per list, drag to rearrange), `SiteIcon.tsx` (cover, else the site's icon from
  `/api/icon?host=`, else a letter; an icon under 48 px is drawn small, never stretched; sites with no icon are
  remembered for two weeks in localStorage `cairn-icons-v2`), `ItemPanel.tsx` (details), `Settings.tsx`, `itemActions.tsx` (menus, Rename = F2),
  `overlays.tsx` (menu, ask box, toast).
- `server/` — dev only: `dev.ts` (the same handlers on port 8787) and `pglite.ts` (a local Postgres). Never deployed.
- `scripts/smoke.mjs` — the click-through check in Chrome.

## Checks before every pull request
`npm run typecheck`, `npm test`, `npm run build`, `npm run test:theme` (if `theme/` changed).
Then the click-through: `CAIRN_MEMORY=1 CAIRN_DEMO=1 npm run dev` in one terminal, `node scripts/smoke.mjs` in another.
New behavior gets a test in `tests/` first (API tests run against a real Postgres in memory).

## Phases
1 Foundation + library (this) · 2 Reader + highlights · 3 Offline · 4 Clipper + iPhone Shortcut + device keys ·
5 Daily Review + reminders + morning email · 6 Tidy up (duplicates, broken links, select-many, exports) ·
7 Hand-offs (take Reading out of Drift, point Updraft at Cairn).

<!-- app-team:begin -->
## App team
This app uses the shared app team (repo app-team). This app's own rules win over the team's files, except on the owner's firm rules for all his apps: one family look, every feature free forever, nothing private in the code, and what waits for his go. An older rule here that says otherwise? Follow the firm rule and tell the Lead, who gets the old line fixed.
- "The owner" is the person this app belongs to. In the thread they talk to, you're the Lead: follow `.team/lead.md`. With a job card, you're a helper: follow `.team/rules.md` and the role it names, and skip the Lead's files.
- **All of this app's rules count for both Claude and Codex.** If `CLAUDE.md` holds more than a line that points here, those are rules too. Codex: read it, and when it's long, search it for the parts your job touches. New rules go in this file.
- **Team scripts** run as `.team/run.cmd X.py`, in PowerShell or Git Bash. It finds a Python even when `python` isn't there.
- **Start by getting the latest,** work on a branch, and push before you stop. The owner works from several computers.
- **Every agent keeps the board true.** New thread: read it with `.team/run.cmd board.py`. Before starting, find or create its issue and `--take "Job (#12)"`. Pick one up from another chat: `--take` with `--from`. Changed or stopping: `--update`. Finished: `--done`, in the same turn. Helpers only use `--note`. The exact lines are in `.team/board.md`. Only `docs/milestones.md` may also track goals. Follow `.team/showcase.md` for visible changes, proven milestones and screenshots.
- **One repo per app.** The board, directions and job issues are in this app's own repo, and that can be public: nothing private on them, no open security hole, nothing about money. The business page and server plan go in the owner's own notes, never on GitHub.
- **He never waits for tests.** A change goes to a preview link he can try within minutes, then you start his next job. Full checks run later, in one batch, before the main version: `.team/previews.md`.
- **Stop and ask first:** database changes, deleting data, sign-in, payments, who can see what, anything public, anything that costs money.
- **The owner's newest direction wins** over older docs, screens and your own memory. Before you change how something looks or works, run `.team/run.cmd directions.py WORD`. A new one? The Lead writes it there in the same turn (`.team/directions.md`).
- **One family look for every app:** `.team/family-look.md`. No fonts, text sizes or colors written by hand.
- **No personal info or keys** in code, commits, pull requests or sample data. Write "the owner", never a name.
- **Use the team's skills.** They are our set ways of doing a job, the same for Claude and Codex: a wish or change `brief`, a new app idea `team-idea-check`, building a new app `team-new-app`, one feature from screen to data `team-feature`, a bug `team-fix`, going public `team-launch`, servers and costs `team-scale`, a check or a messy app `team-review`, junk files `team-cleanup`. No skill button? Read `.agents/skills/<name>/SKILL.md`. Where a general add-on skill covers the same thing, like brainstorming, planning, branches or reviews, the team's way wins.
- No favourites between Claude and Codex. The Lead picks with `.team/lead.md`, `.team/models.md` and `.team/scoreboard.md`, and hands work over with `.team/handoff.md`.
- Plain words to app words: search `.team/word-book.md` and `.team/my-words.md`.
- Don't edit the team's files here. Change them in the app-team repo, then run its installer. `.team/my-words.md`, `.team/scoreboard.md` and `.team/app.json` are the exceptions.
<!-- app-team:end -->
