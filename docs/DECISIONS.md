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
