# Baseline

A local tennis league: players sign up and get a player card, admins approve them, approved players sign up for tournaments, and anyone can compare two players head to head (like the ATP Head 2 Head page). Built as a copy of Nexus (`~/code/personal/nexus`, League of Legends tournaments) with the League of Legends parts swapped for tennis.

Specs live in `docs/`.

## Ports

This project uses ports **3600-3699** and nothing outside that range. Other projects run on this machine: never stop a process you didn't start.

- App dev server: 3600 (a git worktree uses its own port in the range, e.g. `PORT=3601 pnpm dev`)
- Postgres: 3610
- Mailpit SMTP: 3611, Mailpit web: 3612

Start dev servers listening on every address (`--host 0.0.0.0` / `-H 0.0.0.0`) and print URLs as http://mini:<port>, never localhost.
