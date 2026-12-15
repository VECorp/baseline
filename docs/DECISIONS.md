# Decisions

Choices made where `docs/tennis-league.md` left a question open, or where the tennis version differs from the app it was copied from. Each one says where it lives, so it is easy to change.

## Open questions from the spec

### 1. What a player registers with

Rating (NTRP self-rating), plays (right or left-handed), backhand (one or two-handed), year started playing, plus the basics Baseline already collected: full name, handle, birth date, hometown, phone (private) and photo. Age is derived from the birth date.

- The NTRP rating takes the place of the old rank. Ratings are `skill_levels` rows (2.5, 3.0, 3.5, 4.0, 4.5, 5.0+), so admins can edit them under Admin > Game.
- Plays takes the place of the old main role: it reuses `player_games.position` and the game's `positions` list (Right-handed, Left-handed), also editable under Admin > Game.
- Backhand is a new column, `player_games.backhand`, with a fixed list in `src/lib/game/tennis.ts` (`BACKHANDS`). It is not admin-editable, because there is nothing to tune.
- UTR was not used: it needs an external account and a paid feed. NTRP is self-rated, which suits a local league.
- Change it: `src/lib/players/profile-input.ts` (validation), `src/components/profile/game-form.tsx` (form), `src/lib/game/tennis.ts` (starting values).

### 2. Tournament formats

Singles and Doubles. Doubles reuses the team machinery: a pair can register together, or a player can sign up alone and be paired by rating. Mixed doubles is not built in. An admin can add a "Mixed doubles" format under Admin > Game, but the app does not check gender.

- Court surface (Hard, Clay, Grass) takes the place of the old game mode. Each tournament picks one, and surfaces are played in both formats.
- Change it: `src/lib/game/tennis.ts`, or Admin > Game at runtime.

### 3. How scores are entered

Sets won in a best-of match (for example 2-1), not game-by-game set scores (6-4 3-6 7-5). This is how the original app scored best-of series, so results, standings, stats and head to head work unchanged. Walkovers, forfeits and DQs need no score.

- Cost of the choice: a head to head page shows "2-1" per match, not "6-4 3-6 7-5". Storing full set scores would need a new score shape in `src/engine/types.ts` and the result dialog.
- Change it: `src/engine/scoring.ts` and `src/components/manage/bracket/result-dialog.tsx`.

## Other decisions

- **Approval.** `player_profiles.approved_at` (and `approved_by`). A new profile starts unapproved. Admins approve in Admin > Players. Unapproved players are hidden from the public player list, search, rankings and head to head, and `assertCanRegister` refuses them, so registration and wait list joins are blocked in one place. Revoking approval blocks new sign-ups only. Admins are notified when a card is waiting and the player is emailed when approved. Change it: `src/server/services/approvals.ts`.
- **Tournaments are in person.** The old "How to join" field (`tournaments.venue_details`, was `online_details`) is now "Where to play" and is shown only to registered players. The old "Online" labels say "In person". Players pay entry fees as before (Zelle or PayPal confirmed by an admin, or the mock card checkout locally).
- **Migrations were reset.** The copied app's 19 migrations (including data moves for old LoL data) were replaced with one `drizzle/0000_init.sql` generated from the tennis schema, since there is no existing data to carry over.
- **Stream links** still accept Discord and Twitch links, as before. Not changed because the spec did not ask.
- **Verify grep.** The `grep` in the spec includes `aram`, which also matches `params` and `parameter` all over any Next.js app. The checked pattern excludes those.
- **Name and look.** The league is "Baseline Tour" (logo: a heavy italic BT ligature, the T's crossbar running on as the B's top; `src/components/site/mark.ts`, source files and the two other directions in `logos/`), styled after a pro tour site: white pages between a deep court-green header and footer, light theme by default. "Baseline" stays the short name (Baseline Rating, the official host).
- **News.** Admins write stories in Admin > News (headline, summary, plain-text story, a 16:9 photo) and publish them. The newest four lead the home page beside the rankings; `/news` lists them all. Change it: `src/server/services/news.ts`.
- **Baseline Rating.** A Glicko-2 rating shown on a 1.00-16.00 scale, replayed from every played match (walkovers and forfeits don't count). A new player starts at 3.00-10.50 from their profile score (NTRP level and years playing, with the Admin > Game weights) with a wide margin of doubt, wider still without an NTRP level. The doubt shrinks with each match and grows back slowly during time away; a rating is "provisional" until it drops to 1.5 points (about five matches). The rating seeds brackets in place of the old hidden Elo, and the ranking points system is unchanged beside it. Change it: `src/engine/rating.ts`.
- **Tour levels.** Futures (under 5.00), Challenger (5.00-7.99), Tour (8.00-10.99), Masters (11.00+). A tournament can be set to a level or left Open; the level is a ceiling, so players rated in it or below may enter and stronger players can't. A level can't change once players have signed up. Change it: `src/lib/rating/tiers.ts`.
- **Paying by hand.** Entry fees go by Zelle, Venmo, Cash App or PayPal, each switched on under Admin > Settings. The player writes a memo with the tournament's name and a payment code (`Winter Open - BT-7K2P9X`), taps "I've sent it", and an admin confirms the payment under Admin > Payments before they're entered in the bracket. Change it: `src/lib/payments/manual.ts`.
- **Confirming email waits for email.** While the site can't send email, nobody is asked to confirm theirs, since there would be no way to. Once email is set up, players who never confirmed are asked to before they register. Change it: `src/server/confirm-email.ts`.
- **Card payments (Stripe) are built but off.** `PAYMENTS_PROVIDER=stripe` takes cards through Stripe Checkout and enters the player from Stripe's webhook, with no admin step. It stays off in production because Stripe prohibits entry fees that promise a prize of value, which is how this league pays prize money. Change it: `src/server/payments/stripe-provider.ts`.
- **Live scoring is a phone page, not a native app (yet).** The umpire's pad at `/score/<match>` runs in any phone browser and can be added to the home screen; a native app can come later and use the same actions. Scores are stored point by point (`live_scores.points`) and replayed by `src/engine/tennis-score.ts`, so undo is exact and two phones can't double-count a rally (each tap names how many points the screen had seen).
- **Umpire or players.** A match with an umpire is scored only by that umpire (and organizers); without one, either player in it can score it. The final point records the result automatically.
- **Viewers poll, every 4 seconds.** Vercel functions can't hold connections open for long, and a local league has few viewers, so `/api/live` is polled (every 20 seconds while nothing is live).
- **Predictions are free, for members admins add.** An admin turns predictions on for each person under Admin > Predictions and gives points by hand (there are no automatic points). Members trade points for rewards admins set up (merch, a free entry) and pick them up in person; an admin marks each one handed over, or cancels it and the points come back. Because points can win something of value, nothing anyone pays for may unlock predictions or buy points: paying to play for prizes is gambling, which needs a state license. Change it: `src/server/services/prediction-club.ts`.
- **A shared pool, not house odds.** The points on a match go into one pool, and the people who picked the winner split it by what they put in, capped at 5x their stake. The house never adds points, so it can't lose. Walkovers, canceled matches, matches whose players changed and matches where nobody picked the winner refund everyone. Payouts are worked out from the result each time they're read, so a corrected result corrects them too.
- **Picks close at the first point.** Choosing who serves doesn't close a match; the first point does, so nobody can pick a match they're watching. Players can't pick their own match, and predicting needs a confirmed email, like registering. At most 500 points per person per match.
- **Find a partner works from ZIP codes, not addresses.** Players opt in under Find a partner > My listing with a ZIP code, how far they'll go, when they can play and what (singles, doubles, just hitting). Distances are worked out from each ZIP code's centre (Census Bureau data in `src/lib/geo/zip-centroids.json`, rebuilt with `scripts/build-zip-centroids.py`), so nobody's home can be found. Others see a rounded distance and an age range (20s, 30s), never the ZIP code or birth date. Only approved players can be listed or ask. Change it: `src/server/services/partners.ts`.
- **Ask to play, then share.** A request carries an optional time and message. Contact details (email, and phone if they added one) are shared both ways only once the other player says yes; there is no chat. One open request per pair, at most 10 waiting at once.
