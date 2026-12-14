# Baseline: local tennis league

## Voice note (cleaned)

> Like this link (https://www.atptour.com/en/players/atp-head-2-head), I want to make an ATP Head 2 Head, but with a local community.
>
> But this time, each user can register with their information and sign up, which creates their player card, and the admins can approve them, and they can all sign up for tourneys, etc. It's like a local tennis league.
>
> Refer to https://github.com/daviddkim03/nexus, which is very similar but for League of Legends, which is esports. I want one for tennis, and keep the UI simple like the Head 2 Head ATP version, with player cards and similar formatting as Nexus too in terms of CRM and tournament hosting.

Answers to follow-up questions:

- Project name: **Baseline**.
- Start as a **copy of the Nexus codebase**, with the League of Legends parts swapped for tennis.
- **Keep entry fees and payouts** as Nexus does them (Zelle/PayPal confirmed by an admin, prize money tracked).

## Goal

A local tennis league app. Each user registers with their information, which creates their player card. Admins approve players. Approved players sign up for tournaments. Anyone can compare two players head to head with a simple UI like the ATP Head 2 Head page, built on player cards. Admin portal (CRM) and tournament hosting work the way they do in Nexus.

## Context

- Reference app: Nexus, local at `~/code/personal/nexus` (same as `github.com/daviddkim03/nexus`, `main` is up to date). Read its `README.md`, `CLAUDE.md`, `AGENTS.md` and `REQUIREMENTS.md` first.
  - Stack: Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind v4, shadcn/ui (Neutral) with react-icons, Drizzle on Postgres, Better Auth, React Email, Vitest, Playwright.
  - Player card: `src/components/player-card/` (`player-card.tsx`, `form-guide.tsx`, `player-card-tilt.tsx`).
  - Head to head: `src/app/(site)/players/[handle]/vs/[other]/page.tsx`, `src/components/player/profile/opponents.tsx`, `opponent-picker.tsx`, `match-list.tsx`, `src/server/queries/player-history.ts`.
  - Sign-up and player info: `src/app/(auth)`, `src/app/onboarding`, `src/lib/db/schema/players.ts`.
  - Admin portal (CRM): `src/app/admin` (users, tournaments, payments, hosts, reports, settings, game).
  - Tournament hosting: `src/app/manage` (host workspaces), `src/engine/bracket`, `src/server/services`.
  - League of Legends specific parts to replace: `src/server/riot`, `src/lib/riot`, `src/lib/game`, `src/app/admin/game`, `src/lib/db/schema/games.ts`, `src/assets/modes`, Riot ID / rank / role fields, LoL wording and demo data in `scripts/seed.ts`.
- UI reference: ATP Head 2 Head (https://www.atptour.com/en/players/atp-head-2-head): pick two players, see them side by side with their player cards, their stats compared, and the matches they played against each other. Keep it that simple.
- Ports: 3600-3699 (see `CLAUDE.md`). Nexus hard-codes 3300, 54329, 1025 and 8025 in `scripts/dev.ts`, `package.json`, `docker-compose.yml`, `.env.example`, `.env.test`, `playwright.config.ts` and `README.md`: move them to the Baseline range.

## Scope

1. Copy the Nexus codebase into this repo (no Nexus git history, no `.env*` secrets, no `node_modules`/`.next`, drop Nexus-only docs such as `docs/opgg-waitlist-launch.md` and `HOMECOURT_REQUIREMENTS.md`). Rename everything Nexus to Baseline (app name, emails, seed accounts like `admin@baseline.local`, database names).
2. Swap League of Legends for tennis everywhere: player information, tournament formats, wording, art, demo data. Remove the Riot integration.
3. Registration: a user registers with their information and signs up, which creates their player card.
4. Admin approval: new players wait for an admin to approve them. Admins approve them in the admin portal. Only approved players can sign up for tournaments.
5. Tournaments: approved players sign up for tourneys, with entry fees and payouts kept as in Nexus. Tournament hosting and the admin portal (CRM) keep Nexus's formatting.
6. Head to head: a simple page like ATP Head 2 Head with player cards, built from Nexus's existing `vs` page.
7. Update `README.md`, `CLAUDE.md` and tests to match.

## Out of scope

- Anything not listed above that Nexus doesn't already have.

## Open questions (not answered before "go")

Pick the simplest choice that fits how Nexus already models the same thing, write each choice in `docs/DECISIONS.md` so it is easy to change later, and list them in the PR description.

1. What information does a player register with (Nexus uses Riot ID, rank, main role, debut year)? For tennis, e.g. rating (NTRP/UTR?), plays (right/left), backhand (one/two-handed), age, hometown, photo?
2. Which tennis formats should tournaments offer: singles only, or singles and doubles (and mixed doubles)?
3. How are tennis match scores entered: full set scores (e.g. 6-4 3-6 7-5), or win/loss only?

## Verify

```bash
cd <worktree>
pnpm install
pnpm lint && pnpm typecheck
pnpm test
pnpm test:integration
PORT=3601 pnpm e2e
grep -rniE "riot|league of legends|nexus|summoner|aram" src scripts README.md CLAUDE.md   # expect no hits
```

Then run `PORT=3601 pnpm dev` (listening on 0.0.0.0) and check by hand at http://mini:3601, at 375px and 1280px:

- Sign up as a new player: the player card is created and shows "waiting for approval"; tournament sign-up is blocked.
- As admin, approve the player in the admin portal; the player can now sign up for an open tournament and pay the entry fee.
- Open the head to head page for two demo players: both player cards side by side, stats compared, their past matches listed.

## Done when

- The app runs on 3600-3699 with tennis everywhere and no League of Legends or Nexus leftovers.
- Users register and get a player card; admins approve them; approved players sign up for tournaments with fees and payouts as in Nexus.
- The head to head page works like the ATP Head 2 Head page, with player cards.
- Lint, typecheck, unit, integration and e2e tests all pass.
- A draft PR is open on `Psyvil-LLC/baseline`.
