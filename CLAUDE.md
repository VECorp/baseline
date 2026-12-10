@AGENTS.md

# Baseline

A local tennis league: players sign up and get a player card, admins approve them, approved players sign up for tournaments, and anyone can compare two players head to head (like the ATP Head 2 Head page).

Specs live in `docs/`. Choices made where a spec left a question open are in `docs/DECISIONS.md`.

## Ports

This project uses ports **3600-3699** and nothing outside that range. Other projects run on this machine: never stop a process you didn't start.

- App dev server: 3600 (a git worktree uses its own port in the range, e.g. `PORT=3601 pnpm dev`)
- Postgres: 3610
- Mailpit SMTP: 3611, Mailpit web: 3612

Start dev servers listening on every address (`--host 0.0.0.0` / `-H 0.0.0.0`) and print URLs as http://mini:<port>, never localhost.

## Dev server

- Start the app with `pnpm dev`, never `next dev` directly. `pnpm dev` caps the dev server's memory, so a runaway Turbopack can't freeze the whole machine.
- Reuse the dev server that is already running on 3600 when you can. A git worktree needs its own copy on another port: `PORT=3601 pnpm dev`, and `PORT=3601 pnpm e2e` for its end-to-end tests.
- Stop any dev server you started once you're done with it.
