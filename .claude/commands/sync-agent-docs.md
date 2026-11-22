---
name: sync-agent-docs
description: Detect and fix drift between the code and the agent context docs (CLAUDE.md files + docs/agent/)
---

# Sync Agent Docs

The agent context docs are:
- `CLAUDE.md` (root), `server/CLAUDE.md`, `client/CLAUDE.md`
- `docs/agent/api.md`, `docs/agent/architecture.md`

Each ends with a `_Last synced: <commit> (<date>)_` line.

## Steps

1. For each doc, read its `Last synced` commit. Run `git diff --stat <commit>..HEAD -- server client` plus
   `git diff <commit>` on the working tree (uncommitted changes count too).
2. Classify every changed file using the mapping table in root `CLAUDE.md` ("Keeping these docs current").
   Pay special attention to:
   - `server/*/models.py`, `migrations/` → data model section
   - `server/*/views.py`, `server/server/urls.py`, `authz/` → `docs/agent/api.md` (paths, auth, filters, bodies)
   - `client/src/utils/serverFunctions.tsx` → helper column in `api.md`
   - `client/src/providers/routes.tsx`, `pages/`, `Navigator.tsx` → routes table in `client/CLAUDE.md`
   - `management/commands/` → command tables (server CLAUDE.md + root README)
   - `Dockerfile`, `deploy_scripts/`, `settings.py`, `config/`, `start_*.sh` → `architecture.md` / root CLAUDE.md
   - anything in the "Cross-stack sync points" table → check that both sides changed together; flag if not.
3. Read the changed code (not just the diff stat) and edit the docs so they are accurate. Keep the terse style;
   remove entries for things that no longer exist. Don't document what's obvious from reading the code.
4. Update `Last synced` to the current `git rev-parse --short HEAD` and today's date on every doc you
   verified, even if it needed no edits.
5. Report: which docs changed, what drift was found, and any cross-stack mismatches or new gotchas.
   Don't commit unless the user asks.

If `$ARGUMENTS` names an area (e.g. `server`, `api`), limit the sync to the docs for that area.
