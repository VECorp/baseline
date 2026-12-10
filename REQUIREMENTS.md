# Local Sports Tournament Platform — Requirements

## 1. Overview

This is a brand new project. Nothing has been built yet.

The goal is a fun, community-style platform for local sports tournaments. People create an account, pay an entry fee to join a tournament, and win prize money if they place. The platform builds fair brackets automatically from each player's profile, and an admin can always change those brackets by hand. Entry fees and payouts are set by the admin.

The site should feel casual and simple, like a local sports community and not a big professional league. It must work well on phones, because most people will sign up and check brackets from their phone.

## 2. User Roles

| Role | What they can do |
|---|---|
| **Player (User)** | Create an account, fill out a player profile, browse tournaments, pay to register, view brackets, schedules, results, history and winnings |
| **Admin** | Everything in the admin portal: manage tournaments, fees, payouts, brackets, results, users, refunds |

Only admins can access the admin portal.

## 3. Supported Sports & Formats

| Sport | Formats | Bracket style |
|---|---|---|
| Basketball | 1v1, 2v2, 3v3, 5v5 | Bracket |
| Tennis | Singles, Doubles | Bracket |
| Ping Pong | Singles, Doubles | Bracket |
| Boxing | 1v1 | Bracket, split into weight classes |
| MMA | 1v1 | Bracket, split into weight classes |

- New sports and formats should be easy to add later (e.g., volleyball, pickleball, soccer). Sports and formats should be configurable, not hard-coded.
- **Team formats** (basketball 2v2/3v3/5v5, tennis and ping pong doubles) allow two ways to sign up:
  1. **Register as a pre-made team.** One player creates the team and invites or adds teammates.
  2. **Register solo.** The system automatically places the player on a balanced team.

## 4. Player Accounts & Profiles

Anyone can create an account (email + password at minimum).

Each player profile includes:
- Full name
- Age
- Height
- Weight
- Years of experience (**per sport**)
- Skill level (**per sport**): Beginner / Intermediate / Advanced (admin may adjust the levels)
- Optional: profile photo, phone number

Players can edit their own profile. Admins can view and edit any profile. For example, an admin can correct someone's skill level if they clearly sandbagged it.

## 5. Player Features

- Browse upcoming tournaments with details: sport, format, date/time, location, entry fee, payout structure, spots remaining, and registration deadline.
- Pay the entry fee online to register (card payment).
- See tournaments they're registered in.
- View the live bracket and match schedule.
- View match results.
- View personal history: past tournaments, placements, and winnings.
- Get a confirmation after registering and paying (on screen and by email).

## 6. Automatic Bracket Generation (Core Feature)

When registration closes, or when the admin clicks "Generate Bracket," the system builds the bracket automatically.

**Inputs used:** experience, skill level, height, weight (and age if useful).

**Rules:**
- **General sports (basketball, tennis, ping pong):** seed players and teams so matchups are fair and balanced. Stronger players should not all be crowded on one side of the bracket.
- **Boxing / MMA:** safety comes first.
  - Group fighters into **weight classes** (admin can define the weight class ranges).
  - Only match fighters who are close in **weight and experience**.
  - If a fighter has no fair match, flag them for the admin instead of forcing a bad matchup.
- **Solo sign-ups in team formats:** automatically form **balanced teams** so no team is stacked.
- **Odd numbers:** handle these cleanly with **byes**, giving the byes to the top seeds.
- Default format is **single elimination**. Build it so other formats (double elimination, round robin) can be added later.

## 7. Manual Bracket Editing (Admin)

The auto-generated bracket is only a starting point. **The admin always has the final say.**

The admin must be able to:
- Swap two players or teams
- Move a player or team to a different spot in the bracket
- Change seeds
- Add or remove players or teams
- Rearrange team members between teams
- Regenerate the bracket from scratch if needed

Editing should be easy, for example drag-and-drop or simple swap controls.

## 8. Admin Portal

### Tournament management
- Create, edit, and cancel tournaments.
- For each tournament, set:
  - Sport and format
  - Date, time, location
  - Max number of players or teams
  - Registration deadline
  - **Entry fee**
  - **Payout structure**, which is fully admin-controlled. Either:
    - Fixed dollar amounts per place (e.g., 1st $200, 2nd $75, 3rd $25), **or**
    - Percentage of the total entry fees collected (e.g., 1st 60%, 2nd 25%, 3rd 15%)
  - Weight classes (for boxing/MMA)

### Running the tournament
- Generate the bracket (Section 6) and edit it (Section 7).
- Enter match results. **Winners automatically advance** in the bracket.
- Correct a result if a mistake was entered.

### Payouts
- When a tournament ends, show who placed and how much each winner is owed.
- The admin marks each payout as **paid**, with an optional note (e.g., "paid via Venmo").
- For team events, show the payout per team, so the admin can decide how to split it among teammates.

### Users & payments
- View all users and their profiles.
- View all payments and registrations.
- **Issue refunds**: for a single player, or for everyone when a tournament is canceled.

## 9. Payments

- Online card payment for entry fees (e.g., Stripe).
- A player is only officially registered once payment succeeds.
- Refunds can be issued from the admin portal.
- Payouts to winners are tracked in the system and marked as paid by the admin. Automatic sending of payouts is not required at first.

## 10. General Requirements

- Mobile-friendly and simple to use.
- Clean, casual, sporty look. It should feel like a local community event.
- Secure login. Only admins can access admin features.
- Brackets should be easy to read on a phone.

## 11. Out of Scope (for now)

- Live streaming or video
- Automatic payouts to winners' bank accounts
- Native mobile apps (a mobile-friendly website is enough)
- Leagues or seasons. Single tournaments only for now.

## 12. Instructions for Claude

Before building anything:
1. Ask any questions you need answered.
2. Propose a tech stack and a step-by-step build plan.
3. Wait for my approval, then build it.
