# Baseline

A local tennis league, run properly. Players build a player card with their NTRP rating, playing hand and backhand, sign up for in-person tournaments and pay online, and play in fair brackets seeded from their rating, experience and results. Admins review and edit every bracket, enter results, and track prize money.

Built with Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS v4, shadcn/ui (Neutral theme) with react-icons, Drizzle ORM on PostgreSQL, Better Auth and React Email. Entry fees are paid by Zelle or PayPal and confirmed by an admin; card checkouts sit behind a provider interface (see [Payments](#payments)).

## Quick start

You need Node.js 22+, pnpm 11 and Docker Desktop. Then:

```bash
pnpm install
pnpm dev
```

That's it. `pnpm dev` starts Docker Desktop if it isn't running, sets up `.env.local`, the database and the demo data the first time, then opens http://localhost:3600. Later runs just start the app. Press Ctrl+C to stop.

- **Admin:** `admin@baseline.local` / `admin-password-1` (created on first run, only for a database on your machine), the super admin. The admin portal is at `/admin`, and Baseline's own tournaments are run in its host workspace at `/manage/baseline`.
- **Demo players** sign in with `first.last@demo.baseline.local` and the password `demo-password`, e.g. `ethan.mensah@demo.baseline.local`.
- **Demo host:** `jordan.rivera@demo.baseline.local` owns Late Night Tennis, a community host with a co-host and a scorekeeper. Its workspace is at `/manage/late-night-tennis`.
- **Email:** everything the app sends locally lands in Mailpit at http://localhost:3612.
- **Payments:** players pay by Zelle, Venmo, Cash App or PayPal once you turn them on under Admin > Settings, and you confirm each payment under Admin > Payments. Locally there's also a mock card checkout that behaves like a real one (see [Payments](#payments)).
- **Admins and the super admin:** admins run the admin portal. The super admin can do all of that too, and is the only one who can make someone an admin or take it away (Admin > Players > a player > Make admin). The super admin is only ever made from the command line, `pnpm make-admin --super you@example.com`, so nobody can lock them out from inside the app; `pnpm make-admin you@example.com` makes a regular admin.

The demo data is relative to the day it's created. Every demo player has an NTRP rating, a playing hand, a backhand and the year they started playing. Baseline runs finished tournaments with results and payouts (singles and doubles on hard, clay and grass), one live tonight, one with a drafted bracket waiting for review, and a few open for registration. Late Night Tennis runs three free events of its own: a finished doubles, and an open singles and doubles. `pnpm db:seed --demo` adds whatever is missing at any time.

## Scripts

| Command                                                   | What it does                                                                                                                                                                      |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                                | Dev server on port 3600 (`PORT=3601` for a second copy; on Linux capped at `DEV_MEMORY_MAX`, default 6G). Uses a database that's already running, otherwise starts docker compose |
| `pnpm build` / `pnpm start`                               | Production build and server                                                                                                                                                       |
| `pnpm lint` / `pnpm typecheck` / `pnpm format`            | ESLint, TypeScript, Prettier                                                                                                                                                      |
| `pnpm test`                                               | Unit tests (bracket engine, payouts, ratings, helpers)                                                                                                                            |
| `pnpm test:integration`                                   | Services against the `baseline_test` database (Docker must be running)                                                                                                            |
| `pnpm e2e`                                                | Playwright end-to-end and accessibility tests (starts the dev server with a 10G cap, or reuses one; a full run needs ~8.5 GB)                                                     |
| `pnpm db:generate` / `pnpm db:migrate` / `pnpm db:studio` | Drizzle migrations and studio                                                                                                                                                     |
| `pnpm db:seed [--demo]`                                   | Tennis and settings, plus demo data with `--demo` (never in production)                                                                                                           |
| `pnpm make-admin [--super] <email>`                       | Give an existing account admin access (`--super`: the super admin, who names admins)                                                                                              |
| `pnpm ui:add <component>`                                 | Add a shadcn/ui component, with its icons switched to react-icons                                                                                                                 |

## Testing

- **Unit** (`pnpm test`): the pure bracket engine in `src/engine` (seeding and byes, strength from rating and experience, balanced teams, edits, best-of series scores, result corrections, placements, payout rounding, Elo), the game settings' validation and generated art, including property-based tests.
- **Integration** (`pnpm test:integration`): real services against Postgres. They cover:
  - the baseline every database starts with (settings, Tennis and Baseline's official host)
  - the game: its starting formats, court surfaces, ratings and hands; saving them from Admin > Game; which formats each surface is played in, editing and retiring surfaces and formats, renaming ratings (one players hold can't be removed), and locking a tournament's surface once players register
  - registrations racing for the last spot
  - duplicate and late payment webhooks
  - the full bracket lifecycle, with corrections that clear later results
  - payouts flagged for review after a paid result changes
  - refunds that take a player out of the bracket
  - best-of set scores in results, stats and head-to-head
  - rankings: points per bracket, the best 10 results from the last 52 weeks, and per format
  - admin pages and queries refusing everyone but admins, and host workspace pages refusing everyone but the host's team (a tournament under the wrong host's address goes to the right one)
  - host pages: who can start one while hosting is closed or open, handles that stay unique whatever their case, and at most 5 per player
  - a host's team: invites that wait for an answer (at most 20 at once), roles, leaving, and never losing the last owner, even when two owners step down at once
  - inviting players to a tournament: once per player, and at most 50 a day per host, even when sent at once
  - court details (where to play): shown only to players who are in, and sent with their confirmation
  - player approval: new players can't register until an admin approves them, and approved players can
  - drafted brackets announced to the host's owners and co-hosts (admins for Baseline's own)
  - who may manage which tournament: every management action, aimed at another host's tournament, refuses that host's outsiders (other hosts' teams, strangers, invitees who haven't accepted, a suspended host) without changing a row; roles (scorekeepers only enter results); hosting closed or open; paused hosts; and services refusing rows from a tournament other than the one they were given
  - a bracket can't be published once its tournament is canceled, even mid-cancellation
  - entry staying free while there's no way to pay
  - Zelle, Venmo, Cash App and PayPal payments: reserving a spot, "I've sent it", confirming or declining, holds that run out, spots taken in the meantime, refunds owed after a cancellation, and a captain paying for the team
  - letting a player in free, asking the organizers to check a payment again, and notifications that match every email
  - the prize rule: the winner's 75% share, capped and rounded up to the dollar per player
  - strikes: an upheld report gives one per tournament (none to Baseline's own host), two in 12 months pause the host even when they land at once, they stop counting after 12 months, and voiding one reinstates a host they paused
  - reports: dismissing or upholding, and answering each only once when two admins answer at the same moment
  - a host's standing: verifying it and taking that back, suspending (the whole team is told why and shut out) and reinstating
  - moving a tournament to another host: its new team runs it and its old one loses it; finished tournaments, hosts in bad standing and entry fees going to a community host are refused
  - featuring a tournament on the home page, and dropping it when it goes back to draft
- **End-to-end** (`pnpm e2e`): Playwright on a phone and a laptop. It covers:
  - sign up, onboarding with a photo and tennis details (NTRP rating, playing hand, backhand, start year), and email confirmation through Mailpit
  - registering and paying at checkout, then seeing how to join
  - paying by hand: turning on Zelle, Venmo, Cash App and PayPal, reserving a spot with a memo (tournament and code), and an admin confirming the payment
  - a payment that can't be found: the player asks the organizers to check again, the admin lets them in free, and it all shows in their notifications
  - an admin running a whole tournament: adding players, drafting and editing the bracket, publishing, series results, a correction, payouts
  - an admin taking a tournament back to draft, moving its courts after players are in, and canceling it
  - a host's team: an admin sets up a host page with an avatar and invites a co-host; the co-host joins, creates and publishes a tournament and invites a player; the player signs up from the email and only then sees how to join; old admin links lead into the workspace; the co-host leaves
  - browsing players, head-to-head and leaderboards
  - hosting a clay court tournament and finding it by court surface; old `/sports` links lead to the tournaments
  - an admin tuning the game under Admin > Game, and being stopped from removing a rating players hold
  - players getting a 404 (and no data) from admin pages and from host workspaces they aren't on the team of
  - the live prize total growing as players pay
  - a teammate joining through a team invite link
  - opening hosting to everyone: a new player starts a host page and a tournament, can't publish once hosting closes again, and can after an admin verifies them
  - an admin featuring a tournament on the home page, handing it to a community host and back, and suspending and reinstating the host
  - axe WCAG 2.1 AA checks on every public page, every admin screen and the host workspace

  The specs create their own uniquely named tournaments, so they can run repeatedly against the dev database.

## Payments

Players pay entry fees in one of two ways.

**Zelle, Venmo, Cash App and PayPal (production).** The admin turns each on under Admin > Settings: the Zelle email or U.S. mobile number (and the name Zelle shows for it), the Venmo username, the $Cashtag and the PayPal.Me name. With all of them off, tournaments can't charge an entry fee.

1. A player registers and reserves a spot. It's held for 24 hours, or until registration closes if that's sooner, with at least 30 minutes to pay. They see (and get an email with) where to send the fee and a memo to write with it: the tournament's name and a payment code, like `Winter Open - BT-7K2P9X`. Venmo opens with the amount and memo filled in; Cash App and PayPal with the amount.
2. After sending it, they tap **I've sent it** and give the name on the account they paid from. From then on the spot is held until an admin acts.
3. The admin finds the payment in their Zelle, Venmo, Cash App or PayPal and taps **Confirm** under Admin > Payments (or the tournament's registrations). Only then is the player registered: they're told they're in, count toward the prize pool and are drawn into the brackets. **Not received** releases the spot and tells the player, with an optional note.
4. A player whose payment wasn't found can tap **I did send it** on their registration and leave a note. It goes back to Payments to confirm, marked "Asked again", and every admin is told.

**Accept for free** is the admin's override: it waives a player's entry fee and registers them right away, instead of waiting for their payment. Players never see it. (To add someone who hasn't registered for free, use "Add player" and choose Comp.)

The Payments menu item counts what's waiting, and the dashboard's to-do list shows it per tournament. A payment confirmed after the brackets were drafted shows on the bracket page, so the admin can rebuild them.

Money paid by hand can't be refunded by the app. A refund the admin makes from the registrations page is recorded after they've sent it back. A refund the app decides on (a cancellation, or a payment confirmed after the spot was taken) goes on the **Refunds to send** list, and the player is emailed again when the admin marks it sent. Players an admin adds by hand can be marked as paid in cash, by Zelle or with PayPal.

**Card checkout.** Card payments go through a `PaymentProvider`, picked by `PAYMENTS_PROVIDER`:

- **`none`** (the production default): no card checkout.
- **`stripe`**: Stripe Checkout. Set `STRIPE_SECRET_KEY` (a restricted key with write access to Checkout Sessions and Refunds) and `STRIPE_WEBHOOK_SECRET`, and add a webhook endpoint at `{APP_URL}/api/webhooks/stripe` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`. The webhook enters the player; no admin step. **Don't turn this on while tournaments pay prize money from entry fees:** Stripe's [prohibited businesses](https://stripe.com/legal/restricted-businesses) list includes "payments of an entry or player fee that promise the entrant or player will win a prize of value", with no approval route. It fits tournaments without prizes, or with Stripe's written OK.
- **`mock`** (the default locally): a fake checkout page at `/dev/checkout/...` whose Pay button runs the same fulfillment code a provider's webhook would. It refuses to run in production, and it keeps the card flow (seat holds, team captains, refunds) working end to end for development and tests. When Zelle or PayPal is on too, players choose.

A card refund always goes back through the provider that took the payment, whatever new checkouts use.

How the money works:

- **Seat holds.** A card checkout holds a seat for 31 minutes. A payment that arrives after its hold lapsed is honored only if there's still room; otherwise it's refunded automatically and the payer is emailed.
- **Refunds.** Only admins refund. A spot a captain paid for is refunded to the captain. A full refund takes the player out of the bracket: their opponent gets a bye, or a walkover if they had already played.
- **Notifications.** Everything a player is emailed about their entry (how to pay, confirmations, refunds, cancellations, brackets) also lands in their notifications on Baseline, behind the bell in the header. Admins get theirs there too.
- **Prize money** is tracked, not paid out by the app. Percent prizes count only confirmed payments. Admins mark payouts paid. If a result changes after a payout was paid, that payout is flagged for review instead of being changed silently.

## Live scores

Matches can be scored point by point from a phone. The scoring rules live in `src/engine/tennis-score.ts`: a match is the list of who won each point, replayed into games, sets, tiebreaks and who serves, so undo just drops the last point.

- **Who scores:** organizers assign an umpire from the match dialog (Umpire tab); anyone with an account can be one. Without an umpire, either player in the match can keep the score. Organizers can always score.
- **The umpire's screen:** `/score` lists their matches (also in the account menu as **Keep score**); `/score/<match>` is a full-screen pad: who serves first, a big button per player, undo. Taps show at once and are sent in order; a second phone that fell behind is refused and reloaded.
- **The result:** winning the last point records the result (sets won) in the bracket, and the winner moves on. Corrections after that go through the normal result dialog.
- **Watching:** "Live now" boxes on the home, tournament and bracket pages poll `/api/live` every 4 seconds, and bracket cards show set scores, the current game and a ball next to the server.
- **Format:** each tournament picks one (Scoring, in its settings): best of 3 with a 10-point match tiebreak (default), three full sets, or no-ad.
- **On a phone:** players and umpires can add the site to their home screen (Share > Add to Home Screen) to open it like an app.

## Predictions

`/predict` lets members pick match winners with points. Admins add members and give points under Admin > Predictions; it's free, and must never be tied to anything members pay for, since points can be traded for rewards (merch, free entries) that admins hand over. A match opens once both players are known and closes at its first live point. The points on a match go into one pool that the people who picked the winner split, up to 5x their stake; there's a season leaderboard. The rules are in `src/engine/predictions.ts` and `src/server/services/prediction-club.ts`.

## Find a partner

`/partners` lets approved players list themselves by ZIP code and find others nearby, filtered by distance, age, NTRP level, singles/doubles/hitting and when they can play. "Ask to play" sends a request; once it's accepted, both players see each other's email and phone. The demo data lists eight players near 90210.

## Wait list, host cut and stream link

- **Wait list.** When a tournament is full, signed-in players can join its wait list (solo spots only). When a registered player drops out (a refund, a host removing them from a free tournament, a released hold, a declined payment), the first person in line gets the spot. Free entry: they're registered right away and emailed. Paid entry: the spot is held for 24 hours (or until registration closes) and they're emailed a link to register and pay; if they don't take it, it passes to the next person. Their rating is read when they get in, so seeding stays by rating. If nobody takes an open spot, the bracket is drafted with a bye. There are no extra days: a tournament keeps one start time.
- **Hosts.** Hosting is free, and any host can charge an entry fee once a way to pay is on. What the entry fees leave after prizes is split 50/50 between the host and Baseline. The tournament overview shows the host their half and shows admins both. It's tracked, not paid by the app: Baseline pays the host's half the way it pays prizes.
- **Stream link.** A tournament can name a Discord channel or Twitch stream (https only). It shows on the public tournament page.

## Google sign-in

"Continue with Google" appears on the sign-in and sign-up pages once Google is set up; without it the button is hidden and email and password work as before. Signing in with Google joins an existing account that has the same email.

1. In the [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an **OAuth client ID** of type **Web application** (set up the consent screen first if asked).
2. Add the authorized redirect URI `{APP_URL}/api/auth/callback/google`, e.g. `https://yourdomain.com/api/auth/callback/google` (and `http://localhost:3600/api/auth/callback/google` for local development).
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (both, or neither) in `.env.local` and in Vercel's environment variables, then redeploy.

## Deploying to Vercel

1. Import the repository into Vercel. `vercel.json` sets the framework and the build command (`pnpm vercel-build`, which runs the database migrations and then `next build`), and only deploys `main`: every deployment runs the migrations, and preview deployments aren't set up yet (sign-in only trusts `APP_URL`, and payments default to mock). Add the variable `ENABLE_EXPERIMENTAL_COREPACK=1` so Vercel installs with the pnpm version pinned in `package.json` (`engines` pins Node).
2. Add **Neon Postgres** from the Vercel Marketplace and connect it to Production. It sets `DATABASE_URL` (pooled, used by the app) and `DATABASE_URL_UNPOOLED` (direct, used by the build for migrations).
3. Add a **Vercel Blob** store for player photos, with **Public** access: photos are served from public URLs, and a store's access can't be changed later. It sets `BLOB_READ_WRITE_TOKEN`. Without it, photos are stored on local disk, which only works in development.
4. Set the other variables:
   - `APP_URL`: your site's URL
   - `BETTER_AUTH_SECRET`: a new random secret
   - `CRON_SECRET`: a random string; Vercel sends it to the cron route
   - `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (optional): turns on Google sign-in, see above
5. Create a **Resend** account, verify your sending domain, and set `RESEND_API_KEY` and `EMAIL_FROM` (e.g. `Baseline <hello@yourdomain.com>`). The site runs without it, but sends no email: nobody is asked to confirm their email (there's no way to), players can't reset a password, and the admin dashboard says email is off. Once email is on, players who never confirmed are asked to before they register.
6. After the first deploy, run `pnpm db:seed` once against production. It adds Tennis, the settings and the official host, never demo data. Then sign up and make yourself the super admin with `pnpm make-admin --super you@example.com`; you can then make others admins from the admin portal.

Turn on Zelle, Venmo, Cash App or PayPal under Admin > Settings before creating paid tournaments. Production refuses to start with mock payments or without Blob or a cron secret. `vercel.json` schedules `/api/cron/tick` once a day (the Hobby plan limit). Nothing depends on that timing, though: when registration closes, the first visit to the tournament page drafts the brackets, and expired seat holds are ignored when counting capacity.

## Project structure

```
src/
  app/            Routes: (site) public and player pages, (auth), onboarding, manage (host workspace), admin portal, api, dev
  components/     UI: ui/ (shadcn), art/ (generated artwork), bracket/, player-card/, site/, manage/, admin/, ...
  engine/         Pure TypeScript bracket engine (no database or framework imports)
  emails/         React Email templates
  lib/            Database schema, auth, env, formatting, game config
  server/
    action.ts     Wrappers every server action is made with: they validate input and check who may call it
    authz.ts      Who may manage which tournament or host
    images.ts     Uploaded images: checked, cropped to their shape and re-encoded
    actions/      Server actions
    queries/      Reads for pages
    services/     Business logic and transactions (registration, payments, brackets, results, payouts)
  test/           Integration test setup and fixtures
e2e/              Playwright specs
scripts/          Seeding, make-admin, the shadcn icon codemod
drizzle/          Migrations
```

How brackets work:

- **Storage.** A bracket is stored as three facts: how matches feed each other, who sits in each first-round slot, and the recorded results. One pure function (`resolve`) derives everything else: who plays whom, byes, standings, and any recorded result that no longer fits.
- **Admin edits.** Edits go through the engine, which rejects anything that would contradict a recorded result.
- **Concurrency.** Every save checks the bracket's revision, so two admins can't overwrite each other. Bracket changes lock the tournament first, so they happen one at a time and none lands in a tournament that's being canceled.
- **Derived data.** Standings, payouts, match history and Elo ratings are rebuilt from results whenever results change, so stats are always correct.

Who can manage what:

- **The host workspace** (`/manage`) is where tournaments are run: each host has its own at `/manage/<handle>`, with its tournaments (registrations, bracket, prizes, settings), its team and its page. Baseline's own tournaments belong to its official host, which admins run through their admin role at `/manage/baseline`. Old `/admin/tournaments/...` links redirect there.
- **Baseline admins** manage every tournament and host. Hosts an admin sets up are verified. Under Admin > Hosts they verify a host (or take that back), suspend and reinstate it, void its strikes, and move a tournament that hasn't finished to another host (one with an entry fee stays with Baseline).
- **Strikes and reports.** Players' reports about a tournament wait under Admin > Reports. Upholding one gives the host a strike for that tournament, and a strike counts for 12 months. Two that count pause the host, which keeps running what it has but can't create or publish until an admin reinstates it (voiding a strike reinstates it too, if that leaves fewer than two). The host's owners and co-hosts are emailed about each strike, and its workspace shows the ones that count.
- **A host's team** manages the host's tournaments once they accept the invite: owners and co-hosts run them, scorekeepers only enter and correct results, and only owners change the host itself (its page and its team). Everyone on the team can see who's on it and leave it, except the last owner. A paused host keeps running what it has but can't create or publish; a suspended one can't do anything.
- **While hosting is closed** (Admin > Settings), only admins create host pages and only verified hosts create and publish tournaments. Once it's open, anyone with a confirmed email can create up to 5 host pages. A host's handle is its public link, so it can't change.
- **Hosts invite players** by handle: each player gets an email and a notification with a link to sign up, and registers like anyone else (at most 50 invites a day per host). A tournament's join details only show to players who are in.
- **Money stays with admins for now.** Entry fees, refunds and adding players directly are admin-only, and only Baseline's own tournaments charge entry fees: other hosts' are free, with prizes they provide. Hosts see their players' names and cards, not their emails.
- **Every action declares who may call it** (`tournamentAction`, `hostAction` and the rest in `src/server/action.ts`); the check runs before the action does, and the services then only write inside the tournament it allowed. A tournament or host that doesn't exist and one you can't manage get the same answer.

The game:

- **Tennis only, in person only.** Every tournament is played at local courts, with court details (where to play, courts and check-in time) that only registered players see. The game's settings live under Admin > Game, no deploy needed: formats, court surfaces, ratings, playing hands, the minimum age and how much rating and experience count in matchmaking. Changes apply to new tournaments; running ones keep the rules they started with.
- **Formats** set the team size: Singles and Doubles to start. **Court surfaces** (Hard, Clay and Grass) are the game modes, and each is played in some of the formats. Each tournament picks a format and one of its surfaces, locked once players register. A format or surface a tournament uses is switched off instead of deleted.
- **Ratings** are NTRP, from 2.5 to 5.0+. Players pick theirs with the hand they play with (right or left), their backhand (one or two-handed) and the year they started playing; admins can correct a rating, and one players hold can only be renamed, not removed.
- **Seeding and teams.** A player's strength starts from their rating and years played, and their Elo rating from real results blends in as they play (half the weight after 6 rated matches). Solo sign-ups in team formats are placed on balanced teams.
- **Scores** are sets won in a best-of match, e.g. 2-1 (not game-by-game set scores). Walkovers, forfeits and DQs need no score.
- **Finding tournaments.** `/tournaments` filters by court surface and format (`?mode=clay&format=doubles`), and the home page has a "Pick your surface" row. Old `/sports/...` links lead there.
- **Artwork.** A tournament can have an uploaded cover. Without one, pages draw generated art from its court surface: a palette and a line drawing of its court (`src/lib/game/art.ts`), with the format in big type on the cover.
- **Featured tournaments.** Admins star published tournaments under Admin > Tournaments to put them in the home page's carousel. With none featured, the carousel shows the next few coming up.

Rankings work the way the ATP's do in tennis (`src/lib/rankings.ts`):

- **Points per bracket.** A finished bracket's size sets what winning it is worth: 50 points under 4 entries, then 100 from 4, 250 from 8, 500 from 16, 1,000 from 32 and 2,000 from 64. How far a player got sets their share: 65% for the final, 40% the semifinals, 20% the quarterfinals, 10% the last 16, and half as much for each round before that. Anyone who finishes a bracket gets at least a point, teammates each get their team's points, and disqualified entries get none.
- **The ranking** adds up a player's best 10 results from the last 52 weeks, so it rewards playing well over playing often, and old results drop off. It can also be narrowed to one format (Singles or Doubles). Ties share a rank, listed by who needed fewer events. Rankings are worked out from placements when they're read, so they're never stale, and each player's move since a week earlier comes from the same results.
- **Where they show.** Leaderboards open on the rankings, next to the stat boards (most wins, best win %, most titles, most winnings). Profiles show a player's ranking, and head-to-head pages show both players'.

Players:

- **Registration and approval.** Anyone can sign up and fill in their card: name, handle, birth date, hometown, photo, NTRP rating, hand, backhand and the year they started. Until an admin approves them (Admin > Players, filter "Waiting for approval", then Approve player) the card says "Waiting for approval", they stay out of the public player list and head to head, and they can't sign up for tournaments. Admins are told when a card is waiting, and the player is emailed when it's approved. Revoking an approval blocks new sign-ups but leaves tournaments they're already in.
- **Head to head** (`/head-to-head`) works like the ATP page: pick two players and see their cards side by side, their numbers compared and the matches they played against each other.
- **Player cards** show a player's photo, NTRP rating, playing hand, record, recent form, win streak, titles and badges, in a theme they pick (Classic, Gold, Ember, Frost, Neon or Jade). A card lays itself out by its own width (container queries): compact in a phone grid, full in the directory. The same card is drawn as a PNG to share or download (`/api/cards/<handle>`) and for link previews; `src/lib/players/card-themes.ts` holds every theme's colors for both.
- **Profiles** open with the player's card at page size, then their tennis stats, matches, tournaments, head-to-head and achievements (First Serve, On Fire, Flex Player, Veteran and more): every badge, earned or still locked. The directory filters players by rating and playing hand.
- **Motion** is decorative and stops for people who prefer reduced motion: the slideshow holds still, nothing lifts or drifts, and countdowns still count.

All times are stored in UTC and shown in the community's time zone, which admins set under Admin → Settings.
