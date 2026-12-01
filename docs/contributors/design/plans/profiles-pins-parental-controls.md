> **ABOUTME:** A proposed design for profiles, the picker, PINs and parental controls: what is
> already decided, the model, the screens in words, the server's tables, endpoints and checks, what
> a determined child can still get round, the phases that would build it, and the owner's open
> questions. Nothing in it is decided until the owner answers.

# Profiles, PINs and parental controls

- **Status:** PROPOSED — written 2026-11-30 by an agent at the owner's request ("a design for
  parental controls and profile switching and PINs"). Every choice below that no decision already
  makes is a proposal, marked as one, with the alternatives; §9 asks the owner.
- **Depends on:** [b2.md](b2.md) phase G (a second factor) before phase H (the picker),
  [parental-controls.md](parental-controls.md) (D84's model), [rules-engine.md](rules-engine.md)
- **Related:** [closed-beta.md](closed-beta.md) (B2's "switching profile asks for its PIN";
  parental controls are Later), [play-state.md](play-state.md)

## 1. What it ends with

A family TV opens on a picker of the household's people. A child picks their own tile and sees only
what their role lets them see; a parent picks theirs and is asked for a PIN. A child who wanders off
their profile meets a PIN, not their parents' library. What a child may not see is refused by the
server, on every path (lists, search, Home rows, artwork, by id, the bytes), not merely hidden by the
client. An item nobody has rated is refused to a restricted profile until a parent allows it.

## 2. What is already decided

The design below builds on these and reopens none of them.

- **A profile is a person** ([D125](../../decisions/working-notes.md)): there is no Profile separate
  from a User. Netflix's "PIN to create a profile" becomes "only an admin creates a person"; the
  profile lock becomes a credential of the person. A Watch Together guest is not a principal and
  accrues nothing. D432 §4: per-person tables keyed on `user_id` need no re-keying.
- **What a person may do is their role** ([D130](../../decisions/working-notes.md),
  [D246](../../decisions/working-notes.md) §1): a role holds capabilities, one visibility predicate
  and default preferences; a person has exactly one role; Administrator and Household are built in;
  a Kids role has `hostWatchTogether` off; the only per-person exception is a deny list. Left open by
  D130: access schedules, and whether Household is editable.
- **Libraries by role** ([D243](../../decisions/working-notes.md) §4): a role lists the libraries
  its members may browse and play; a library taken back is gone everywhere at once, because every
  list, search, title, play and byte request asks one function of who is asking (`auth.Reach`
  today).
- **Certifications** ([D84](../../decisions/working-notes.md)): a certification is
  `(system, code)` with an order defined per system, never one number, because flattening fails
  open. A kids profile is a grantee plus a predicate, the fifth binding of D75's rules engine, and
  inherits D76's fail-closed rule. An item with no certification in the household's system is
  unrated, a third state, never permitted by default.
- **Fail closed** ([D164](../../decisions/working-notes.md),
  [D132](../../decisions/working-notes.md)): a restricting rule that cannot be evaluated denies; an
  item a rule cannot judge is denied and queued. D131–D134 (parental-controls.md): a restriction is
  a vector (Kijkwijzer's axes); templates are copied seeds; roles are authored by previewing; the
  launch screen shows a count of what waits, never a list, from a maintained counter
  ([D134](../../decisions/working-notes.md)).
- **What a PIN may do** ([D150](../../decisions/working-notes.md) §4): a PIN may gate a switch to a
  more-privileged profile on a device that is already authenticated. It may never authenticate a
  session, obtain or issue a token, or admit an administrator. auth.md and threat-model.md assert
  that no code path accepts a PIN as authentication.
- **The owner's answer to b2 question 9** (2026-11-27, "Go with your recommendations"): an admin
  chooses which people appear in a household's picker, and an admin account never does; each person
  may set a 4–6 digit PIN on their own profile; switching to a profile with a PIN asks for it, under
  the sign-in's failure limit; a TV opens on the picker at start, elsewhere the picker is in the
  account menu; a switch issues a session for the chosen person on the same device, and signing out
  ends both; a profile has no password unless an admin gives it one; kids' restrictions (D84) are
  not in B2.
- **Devices and sessions:** a device keeps its identity across sign-ins, proven by its secret
  ([D221](../../decisions/working-notes.md)); a device is activated by a code entered on a device
  already signed in ([D288](../../decisions/working-notes.md)); a session so activated is
  device-scoped and can neither administer nor change the account's security
  ([D292](../../decisions/working-notes.md) §4, D294 §4); signing out on the device removes it
  (D320). A device's own settings (sound offset, data caps) stay with the device (D492, D493).
- **People are made by an admin** ([D218](../../decisions/working-notes.md), revised by D246 §2 and
  D466): set up in full, or invited by a link.
- **Guests and casts:** the link is the grant ([D117](../../decisions/working-notes.md)); a guest
  sees the stream, not the library ([D122](../../decisions/working-notes.md)); a Watch Together
  viewer is an ephemeral account under a hidden role (D246 §3); a signed-in member's viewing is
  their own too ([D267](../../decisions/working-notes.md)). A cast is a delegation of the sender's
  session ([D135](../../decisions/working-notes.md),
  [D337](../../decisions/working-notes.md)); any Google Cast device receives under a grant for that
  cast alone ([D465](../../decisions/working-notes.md)); "Cast to this device" by code makes a
  guest receiver only for a code the person entered for themselves (D469).
- **Play starts at once** ([play-state.md](play-state.md)): "Selecting an item plays it
  immediately. No resume prompt, no profile picker and no detail page in between." The picker
  stands before Home, never between a tile and its playback.

What exists in the code (checked 2026-11-30): the `user` row (`password_hash` may be NULL, which is
how a person with no password is stored), `role` and `role_library`, the `"grant"` table holding
sessions by SHA-256 with their `device_id`, the `device` table, and `auth.Principal` with its
`Reach` passed to store queries. There is no PIN, no picker, and no certification stored anywhere:
the TMDB fetch asks for neither `release_dates` nor `content_ratings`, and an NFO's `mpaa` is not
read.

## 3. How others do it

Researched 2026-11-30; notes in `/yoloai/cache/http/profiles-pins-2026-11-30/`. Where only a
third-party guide or a search summary was available, the claim is marked UNVERIFIED.

- **Netflix** (help.netflix.com, "How to add, edit, or remove a profile PIN", fetched
  2026-11-30): "Enter 4 numbers to create your Profile Lock PIN." On mobile, setting one starts
  with "Verify your identity by entering your Netflix account password"; editing or removing it on
  the web takes a code sent by email or phone, or the password. A forgotten PIN is changed at the
  account page, never recovered. A box, "Require PIN to add new profiles", is offered only with a
  lock on the main profile. Parents' guides (UNVERIFIED as to how common it is) name the usual way
  round: a child leaves the kids profile and opens an unlocked adult one.
- **Disney+** (third-party guides only, UNVERIFIED): a 4-digit Profile PIN gates entry to a profile
  but does not change its rating; Junior Mode and a chosen rating exclude each other; "Kid-Proof
  Exit" is described as "a challenge, not a lock"; unrated titles need the highest rating. Guides
  disagree on Junior Mode's range.
- **Apple TV** (Apple Support and third-party guides; menu names differ by version, UNVERIFIED in
  detail): tvOS 26 can open on a "who's watching" picker ("Choose Profile on Wake"); restrictions
  are device-wide behind a 4-digit passcode, not per person; no recovery for a forgotten passcode
  was found in Apple's pages beyond resetting the device's settings.
- **Plex** (support.plex.tv refused the fetch, 403; the rest from Plexopedia and Plex's forum,
  UNVERIFIED): a Plex Home admin sets and resets a managed user's PIN; a PIN is asked when switching
  to a user who has one; any managed user may switch to any other, so a restricted user reaches what
  an unlocked one sees. Forum complaints: every unrated file (home videos) vanishes for a restricted
  user, and managed users reached Discover and Watchlist titles beyond their restriction.
- **Jellyfin** (jellyfin.org, 10.9.0 release notes, fetched 2026-11-30): "The EasyPassword (PIN)
  feature has been removed as this was a big security risk especially for administrator accounts;"
  "QuickConnect login is still supported however." Per-user parental controls include blocking
  items with no or unrecognised rating (third-party guides, UNVERIFIED as to the current label).
- **Emby** (community forum only, years old, UNVERIFIED): the PIN is a password on the user, and "a
  user cannot authenticate with a PIN if logged out"; users can be hidden from the login screen.
- **Infuse** (a third-party comparison, UNVERIFIED): multiple users come from tvOS profiles, since
  Infuse 8.2; Infuse has no PIN lock of its own.

What the field teaches, and this design takes: a PIN that is a password (Jellyfin's) was withdrawn
because it opened admin accounts, which D150 already rules out; a PIN is worth only as much as the
least-locked profile beside it (Netflix, Plex), so the picker must say which wider profiles are
unlocked; a forgotten PIN is reset by something stronger, never recovered; unrated items fail
closed, and the complaint that follows (home videos vanish) is answered by letting a parent allow
them, not by failing open.

## 4. The model (proposals)

### 4.1 Profile, person, session, device

- **A profile is a person** (D125). Nothing new is a profile; a tile in the picker is a person.
- **The picker belongs to the household, not to a device.** An admin marks which people are *in
  the picker* (Q9). An admin account never is.
- **A device belongs to the person who activated it** (today). PROPOSED: a device offers the picker
  only when its current person is in the picker. A device signed in by someone outside the picker
  (a lodger, a grown child with their own account) never shows it, because otherwise anyone in a
  narrow role could reach a wider member who has set no PIN.
- **A switch is a trade of sessions.** PROPOSED: the device presents its live session and its
  device secret; the server checks that both are valid on that device, that the target is in the
  picker, and the target's PIN if they have one; it then issues a device-scoped session for the
  target on the same device and revokes the presenting one, in one transaction. No parent token is
  left in the browser's storage for a child to lift. This reads D150's "may never obtain or issue a
  token" as: a PIN never creates authentication where there was none; it re-points a session the
  device already holds, within the household's picker. The reading is the owner's to confirm
  (question 1).
- **What a switch can never yield:** `administer`, or a change to anyone's password, PIN, second
  factor or devices. The session a switch issues is device-scoped (D292 §4), always.
- **What follows the profile, what stays with the device:** preferences, play state, Up next and
  watch history follow the person (they are keyed on `user_id`); the sound offset and data caps
  stay with the device (D492, D493).

### 4.2 The PIN

- **Set by its owner** on their own account page, after their password (the owner's Q9: "each
  person may set a 4–6 digit PIN on their own profile"). PROPOSED: an admin may also set or clear
  the PIN of a person who has no password (a child's profile), since no one else can.
- **Stored** as an argon2id hash on the person, like the password; never shown, never logged.
- **What it protects:** a switch *to* its owner on a picker device. **What it does not:** signing
  in anywhere, a session from a signed-out state, an API call, an admin page, a device activation,
  a reset of anything. A PIN typed anywhere but the picker means nothing to the server.
- **Failures.** The owner's Q9 says "under the sign-in's failure limit". PROPOSED: the same limiter
  code, but a counter of its own, keyed by the device and the target person, so a child guessing a
  parent's PIN on the TV slows and then stops PIN tries there, and never slows the parent's
  password sign-in elsewhere (auth's invariant from audit A13: no stranger locks a person out).
  After the limit, the picker offers the person's password instead (question 4).
- **Forgotten.** Never recovered. Its owner clears or changes it from their account page after a
  password sign-in on any of their devices; an admin may clear it on the person's page. Clearing is
  recorded in the person's activity.
- **A member with no PIN** is open to anyone at a picker device. PROPOSED: while any restricted
  person is in the picker, each unlocked member wider than them sees a line on their account page
  saying so, and the admin's People page shows which picker members are unlocked (problems first,
  principles §40).

### 4.3 The admin-parent

An admin is never in the picker (Q9), yet on a shared TV the parent is often the admin. PROPOSED:
the TV's picker offers no admin tile; a parent who is an admin returns to their own profile on the
TV by the existing D288 activation (the TV shows a code, the parent enters it on their phone), which
gives a device-scoped session and no admin rights on the TV, as today. One mechanism, no new
credential. Alternatives in question 2.

### 4.4 Signing out on a picked profile

The owner's Q9 says signing out ends both sessions, and D320 removes a device signed out on itself.
On a family TV that means a child pressing Sign out un-pairs the TV. PROPOSED: on a picker device,
the account menu offers *Switch profile* (back to the picker) and keeps *Sign out* for the device's
activating person, behind their PIN or password. A child signing out is a nuisance, not an
escalation, so this is convenience, not security (question 5).

### 4.5 Back to the picker

PROPOSED: a picker device returns to the picker at start (Q9) and after a set idle time with
nothing playing (a default chosen per device), so a TV left on a parent's profile is not open the
next morning. Playback is never interrupted by it.

### 4.6 How a kids profile limits what is listed and played

In three steps, each usable on its own:

1. **By library** (works today): a Kids role whose libraries are the children's, with
   `hostWatchTogether` and `download` off. `Reach` already confines every list, search, title,
   artwork, play and byte request.
2. **By certification** (D84): each item carries certifications `(system, code)` from TMDB's
   `release_dates` (films) and `content_ratings` (series) and an NFO's `mpaa`; a curated order
   table per system (MPAA, US TV, BBFC, FSK, Kijkwijzer and others) ranks the codes; the household
   chooses its system; a role may carry a ceiling in that system. An item whose certification in
   the household's system is absent is *unrated* and is refused to a role with a ceiling (D84,
   D132), unless the role allows it. An episode is judged by its own rating where it has one and its
   series' otherwise, the stricter winning. The check joins `Reach` in the one access function
   (D243 §4), so a refused item is absent from lists, search, Home rows, Up next, artwork and by-id
   requests, and its bytes are refused.
3. **By rules** (D75, D131–D134): axes, templates, previewing a role, the pending count. Later.

**Unrated home videos**, the field's loudest complaint: a parent allows a whole library to a role
regardless of rating (a flag on `role_library`), or allows single items. Both are explicit grants,
so failing closed still holds.

**The server refuses; the client never decides.** The client is given only what the role may use
(principles §10); it hides nothing itself, so a crafted request finds nothing more.

### 4.7 Shared TV, phone, cast, Watch Together, a guest by link

- **Shared TV:** the picker at start; the PIN on wider profiles; back to the picker when idle.
- **A child's own phone or tablet:** activated for the child alone (D288; an admin may enter the
  code for them); no picker unless the admin marks the device's person into it.
- **Cast:** a cast plays under the sender's session (D135), so a child casting gets a child's
  reach; a TV receiving a cast plays what the sender may see, whatever profile the TV is on.
  PROPOSED: "Cast to this device" (D469) is refused from a restricted profile, since it signs a
  device in (question 6).
- **Watch Together:** a Kids role cannot host (D130). A child joining a parent's session sees the
  host's stream, because the link is the host's grant (D117, D122). PROPOSED for the first phases:
  a signed-in restricted member's join is not checked against their ceiling; the threat model says
  so, and question 7 asks whether it should be.
- **A guest by link** is not a person and has no profile (D125); nothing here changes.

## 5. The screens, in words

Each screen uses the catalogue's parts and passes ui.md's checklist: a mouse, a finger at 44px, a
keyboard and a TV remote (arrows and OK; Back closes the innermost layer) reach every control; the
focus ring always shows; it works at 360, 1280 and 1920 px; tokens and locale files only; colour is
never the only cue; problems come first.

- **The picker** (PickerScreen): a heading "Who's watching?", a row of tiles, one per picker member,
  each with a name, an avatar and, for a member with a PIN, a lock mark with a text label (not
  colour alone). The row is one focus stop with arrows between tiles (rule 5). OK on a tile without
  a PIN goes to that person's Home; on a tile with one it opens PIN entry. Below, one quiet link,
  "Someone else? Activate with a code", opens the existing device activation (§4.3). Back on the
  picker does nothing at start; reached from the account menu, it returns to where it came from.
- **PIN entry** (a Dialog: a footer, one field, rule 6): the person's name and "Enter PIN"; one
  masked numeric Field (an identifier, so a Field, not a Stepper, rule 14) of 4–6 digits; on a TV,
  OK opens the on-screen keyboard, and a remote's digit keys type directly where it has them. The
  footer has Cancel and OK, and focus starts in the field (this is entry, not a confirmation, so
  rule 8 does not apply). A wrong PIN says "That PIN is wrong" under the field and clears it. At the
  limit: "Too many tries. Try again later, or use your password", with a button that opens the
  password field in its place.
- **A switch from elsewhere:** the account menu's first item, *Switch profile*, opens the picker as
  a page. Switching keeps the device's settings and lands on the chosen person's Home.
- **A forgotten PIN:** PIN entry has a "Forgot PIN?" link that says, in plain words, "Sign in with
  your password on any of your devices and change it on your account page, or ask the person who
  runs this server." It does nothing else; nothing is sent.
- **Setting a PIN** (account page, Security section): "Profile PIN" with Set, Change and Remove;
  each asks for the password first (it is account security, so a device-scoped session cannot reach
  it, D292 §4). One line explains: "Asked when someone switches to you on a shared TV. It cannot
  sign anyone in." Where §4.2's warning applies, it shows here first.
- **Making a kids profile** (People, an admin's page; a task of several steps, so a page, rule 6):
  name, role (a Kids role offered first when one exists), "No password: this person only uses
  shared devices" (on by default for a Kids role), "Show in the picker" (on), and an optional PIN.
  A preview line says what the role sees: how many libraries, and how many items are unrated and
  hidden (a count, never a list, D134).
- **An item refused:** a refused item is not listed, so nothing in a list is refused. A link or
  bookmark to one gives a page saying "This isn't available on this profile", with *Switch profile*
  and *Home*. It names nothing about the item (question 8).

## 6. The server

### 6.1 Tables (the next migration step, append-only)

- `user.pin_hash TEXT NULL` (argon2id, like `password_hash`).
- `user.in_picker INTEGER NOT NULL DEFAULT 0`, refused for a person whose role has `administer`
  (checked in auth, with a test).
- `device.picker_idle_minutes INTEGER NULL` (§4.5; NULL is the default).
- Phase 3: `certification(item_id, system, code, source)`; `certification_order(system, code,
  rank)` seeded from a curated file; the household's system as a server setting.
- Phase 4: `role.ceiling_system` and `role.ceiling_code` (NULL for none);
  `role_library.allow_unrated`; `role_item_allow(role_id, item_id)`; a maintained counter of
  unrated items per role.

### 6.2 Endpoints

- `GET /api/v1/picker`: the picker members for this device (name, avatar, has a PIN), only when
  the device's person is in the picker; otherwise not found.
- `POST /api/v1/session/switch` `{to, pin?}`: with the live session and the device secret; trades
  them as §4.1 says; answers a failure no sooner than the sign-in's set time; counts on the PIN
  limiter. Never accepted without a live session; never for an admin target.
- `PUT` and `DELETE /api/v1/account/pin`: a full (not device-scoped) session and the password.
- `PUT /api/v1/people/{id}/picker` and `DELETE /api/v1/people/{id}/pin`: `administer`.
- Phases 3–4: a role's ceiling and allow lists on the existing role endpoints.

### 6.3 Checks

- The switch, the PIN and the device secret are checked together in `internal/core/auth`, beside
  the limiter; the API asks auth, never the store, as today.
- A test that no endpoint but the switch reads `pin_hash`, and that the switch refuses with no live
  session, with another device's session, and for an admin target: the test b2 phase H names.
- The certification check sits in the one access function with `Reach`, so every path inherits
  it; an invalid ceiling denies (D164).

## 7. Threat model: what a determined child can and cannot do

**Cannot:** reach a parent's profile without the PIN where one is set; guess a PIN quickly (the
limiter, then the password); slow a parent's own sign-in by guessing; find a parent's token in the
browser after a switch (it was revoked); open an admin page from any switched session; see a
refused item by a crafted URL, search or artwork request; see unrated items unless a parent allowed
them; host a Watch Together session.

**Can:**

- Use any wider picker member who has set no PIN. The picker and the People page say which.
- Use a parent's phone or laptop left unlocked and signed in: the device's own lock is the only
  guard, as with every service in §3.
- Watch a TV a parent left on their profile, until the idle return (§4.5).
- Learn a PIN by watching it typed. A PIN is short by design; changing it is the answer.
- Know a parent's password, which defeats everything here, as it does Netflix's lock.
- Watch what a parent streams to them in Watch Together, or casts to them (§4.7), by design.
- See a film whose certification is wrong at its source (TMDB, an NFO): the server judges the data
  it has. A parent can deny the person the item (D130's per-person deny list).

## 8. Build phases

Each phase is one batch.

1. **The picker and the PIN** (b2 phase H). Needs b2 phase G (a second factor) on main first, so a
   switch cannot become a way round it, and the owner's answers to questions 1–5. The schema of
   §6.1's first three lines, the switch, the PIN limiter, the picker, PIN entry, the account page's
   PIN, People's picker toggle, the idle return, and the test that no path authenticates by PIN.
   VQ items for the TV remote.
2. **Kids profiles by library.** Needs phase 1. A seeded Kids role (its capabilities as D130 says),
   "No password" made plain on People, the kids-profile page of §5, the refused page.
3. **Certifications stored.** Needs nothing above it: TMDB's `release_dates` and
   `content_ratings`, an NFO's `mpaa`, the order table, the household's system, shown on an item's
   page. Nothing refused yet.
4. **A ceiling per role.** Needs 2 and 3: the ceiling, unrated refused, allow by library or item,
   the count on the launch screen (D134), in the one access function.
5. **The rules engine's binding** (D75, D131–D133): axes, templates, preview. Later, as
   closed-beta.md says.

## 9. Open questions for the owner

**Parked** (the owner, 2026-12-01): the design may be more than its threat model needs; the owner
reads it before any of it is built, and nothing here is asked again until then.

Most important first. Nothing here is asked that a decision already answers.

1. **Is a switch a trade of sessions?** D150 §4 says a PIN may never "obtain or issue a token";
   your answer to b2's question 9 says a switch "issues a session for the chosen person".
   Recommended: read them together as §4.1 does (the device's live session and secret are traded
   for the target's, device-scoped; the PIN alone creates nothing), recorded as a decision amending
   D150 §4's wording. Alternative: one session that changes its person in place (no new token, but
   the session's identity changes under its holder, and everything keyed on it must notice).
2. **How does an admin-parent get back to their profile on a shared TV?** Recommended: by D288's
   code from their phone (§4.3). Alternatives: an admin tile asking for the password and giving a
   device-scoped session (a second way to sign in, against principles §41); or a separate
   non-admin account for the parent (two accounts for one person, against D125's spirit).
3. **Which devices offer the picker?** Recommended: those whose current person is in the picker.
   Alternatives: only devices an admin marks shared (safer, one more setting); or every device of
   the household (simplest, but a narrow-role person reaches unlocked members).
4. **After too many wrong PINs:** recommended: a separate counter per device and target, a few
   tries then a growing wait, with "use your password" offered at once. Alternative: the password
   limiter's own counter, as your answer says literally, which lets a child slow a parent's sign-in
   everywhere.
5. **Sign out on a picker device:** recommended: *Switch profile* for everyone, and *Sign out*
   (which removes the TV, D320) only for its activating person, behind their PIN or password.
   Alternative: your answer as written, where anyone signing out un-pairs the TV.
6. **"Cast to this device" from a restricted profile:** recommended: refused. Alternative: allowed,
   since what plays is the sender's.
7. **A restricted member joining Watch Together:** recommended: not checked in phases 1–4, said
   plainly in the threat model. Alternative: a join refused when the film is beyond the joiner's
   ceiling (a member, not a guest, so it can be checked).
8. **What a refused item says:** recommended: "not available on this profile", naming nothing.
   Alternative: the plain not-found page, indistinguishable from an item that never existed.
9. **The household's rating system:** recommended: one per server, chosen at setup from the locale,
   changeable by an admin. Alternative: one per role (a household of two countries), which
   multiplies the order tables a role is judged by.
10. **Unrated home videos:** recommended: an "allow unrated" flag per library on a role, plus allow
    per item. Alternative: per item only (stricter, more work for a parent).
11. **The Kids role:** built in and fixed, like Household, or a copied seed (D132's templates)?
    Recommended: a copied seed, editable. This touches D130's open question on whether Household is
    editable.
