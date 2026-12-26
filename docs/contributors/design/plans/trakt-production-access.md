> **ABOUTME:** The plan for asking Trakt for production access: what Trakt's form asks, with
> text the owner can paste; where the client id lives in the code today and the offer to take it
> at run time; what keeps the development registration alive meanwhile; the owner's steps and
> questions. The owner's to decide.

# Trakt Production Access

- **Status:** SKETCH — 2026-12-25, written at the owner's request (the plan file
  navigation-and-widgets-answers-2026-10-27.md, "Trakt's production access", 2026-12-17);
  nothing filed with Trakt, nothing built. **Left until later by the owner** (2026-12-25: "We leave
  this alone until later. It's working well enough for the beta."). §5's step 2, which keeps the
  registration alive past 2027-01-03, was done long before this plan: both households' accounts are
  linked on production (the owner, 2026-12-26; A150).
- **Depends on:** [trakt.md](trakt.md) (the integration, built), and its "Trakt's API Use Policy,
  set against the build".
- **Decisions:** none of its own. It applies [D610](../../decisions/working-notes.md) (one Trakt
  app of the project's, each person linking their own account) and
  [D194](../../decisions/working-notes.md) (secrets), and its §3 offer follows the TMDB key's
  shipped default with an override ([D527](../../decisions/working-notes.md) §1.3).

## 1. Why now

A beta tester could not link Trakt: the project's app is a **Development** app, which serves its
owner and up to 16 people invited. The owner invited him for now and filed this for later. Two
dates press on it:

- **The development registration can be deleted.** Trakt deletes "API app registrations after 30
  consecutive days with no usage", and also "registrations that have only been used for testing
  during their first 30 days". The app was registered 2026-12-04, so its first 30 days end
  **2027-01-03**. Deleted, it takes its client id with it: every household's link breaks until a
  release carries a new id (§3), and every person links again.
- **Every household past the sixteenth person cannot link at all** while the app stays in
  Development.

## 2. What Trakt asks, with text to paste

Read 2026-12-25 in Trakt's `trakt-api` repository, `projects/developer/src/lib/guides/create-an-app.md`
(updated 2026-11-17), "Going to production". The request is made from the app's page on trakt.tv,
**My Apps → the app → Request Production access**. A grant gives a **separate Production app with
its own client id**; the Development app stays, as a sandbox. A request no automatic check flags
is granted at once; a flagged one waits for a person, "usually within a few business days". A
client secret, if asked for, is always reviewed by a person. Trakt also reviews apps after they go
live: information that does not match the app gets 14 days to be corrected, then suspension.

Trakt asks for the following. The drafts are the owner's to change.

1. **A short description, 100 to 500 characters.** Draft (about 420):

   > Orpheum is a free, open-source, self-hosted media server for films and series. Each
   > household runs its own server at home. A person who chooses to link their own Trakt account
   > has what they watch scrobbled as they watch it, and their watched history and resume points
   > kept the same between their server and Trakt. Linking uses the device-code flow, and the
   > token stays on the household's own server.

2. **At least one link to the app.** Draft: the repository, `https://github.com/kstenerud/orpheum`,
   and the website, `https://orpheum-app.com`.

3. **A link to the privacy policy.** The web client's Privacy page is readable signed out, "a
   reviewer with no server among them" (`web/apps/web/src/app.tsx`), and has a Trakt part (what is
   sent, the token, why and how long, an admin's switch, Trakt's own policy). Draft:
   `https://orpheum.cc/privacy`, once step 1 of §5 has confirmed it shows there signed out.

4. **At least one link showing the notice** "Orpheum uses Trakt but is not endorsed or certified by
   Trakt". The line is on the Trakt card of a person's settings
   (`web/apps/web/src/locales/en-trakt.ts`, `attribution`), which a reviewer cannot reach. Trakt
   accepts "a page, a README, or a screenshot or video you host". The public pages carry it
   nowhere today: question 2 of §7.

5. **Monthly active users expected, how the app uses Trakt, and which other services it relies
   on.** Draft:

   > Expected: under 50 monthly active users in 2027 (a closed beta of a few households, growing
   > slowly). Use: each person links their own account by the device-code flow; their server
   > scrobbles start, pause and stop for films and episodes; reads the person's watched history,
   > playback progress, last activities and settings; and adds or removes history entries when the
   > person marks a title watched or unwatched. Each server calls Trakt only for its own linked
   > people, reads in the background at most hourly a person, writes at most one a second a
   > person, and backs off on 429. Other services: The Movie Database (metadata and artwork) and
   > OpenSubtitles (subtitles, where an admin sets a login).

   The use matches the code: the endpoints in `internal/core/providers/trakt/`, the hourly read in
   its `doc.go` (Invariants), the write limit in trakt.md's Policy table.

6. **Production redirect URIs**, asked "for apps that sign users in with PKCE". Orpheum signs in
   by the device-code flow, which has none: leave it empty. One thing to watch: a refresh sends
   `redirect_uri` `urn:ietf:wg:oauth:2.0:oob` (`outOfBand`, `client.go`), and Trakt says production
   apps do not accept "localhost or custom app schemes". Whether a production app refuses that on a
   refresh is unknown; step 7 of §5 tries it before any release carries the new id.

7. **A client secret, optional.** "Apps get no Client Secret by default. If your server exchanges
   and refreshes tokens itself, ask for one in the same form and tell us why." Orpheum's server
   does refresh tokens itself, but a secret would ship in public source, and the integration works
   without one (trakt.md, "A refresh sends no client secret"). Question 4 of §7.

Trakt's terms for any app, which bind the owner as the app's holder: keep the account's email and
the app's information current; **watch and subscribe to notifications of the `trakt/trakt-api`
repository**, where API changes are announced; follow the branding requirements; one app only,
never more to get around limits. Creating an app needs a verified GitHub account connected on My
Apps.

## 3. The client id today, and the offer to take it at run time

**Today.** `clientID` is a constant in `internal/core/providers/trakt/client.go`, the Development
app's id, sent in the body of the device-code request, the token poll, a refresh and a revoke, and
as the `trakt-api-key` header of every API call. Nothing configures it: no config key, no setting,
no environment variable. It is public by nature (a published client's id ships with it) and has no
secret beside it. Changing it is a source change and a release.

**The consequence.** The Production app's id reaches a household only in a release that carries
it, and only once that household updates. A link made under one app's id is that app's: a token
the Development app issued is not expected to work with the Production app's id (not verified;
step 7 of §5). So the switch, however the id arrives, also means **every linked person links
again**, unless the server keeps using the id each link was made with.

**The lead's offer (not ordered): take the id at run time.** Three ways, which can combine:

| Way | Reaches | Cost |
| --- | --- | --- |
| A. The project's discovery serves the id, as it serves the Cast receiver's application id today (connectd's `-cast-receiver-app-id`, handed to the client) | every household enrolled with the project's discovery, at once, with no release and no admin's step | a field in what the core reads from its discovery; a core with no discovery or another discovery keeps the shipped id |
| B. A config key, `[trakt] client_id` in the server's config | a household that sets it: a self-hoster with their own Trakt app | each admin edits a file; no use for switching everyone |
| C. A shipped default, as now, overridden by A or B | every server, as a fallback | none beyond A or B |

**Recommended: C with A**, the TMDB key's pattern (a shipped default, overridden where set,
`internal/core/providers/tmdb/shipped.go`), with the id each link was made under **recorded on the
link**, so existing links keep working under the Development id while new ones are made under the
Production id, and the card offers "Link again" to the rest. The Development app's 16 invited
places cover today's links meanwhile, and Trakt keeps the Development app as the sandbox. This
also covers a deleted or blocked registration: the project names a new id in one place. Size:
about a day with tests (the discovery's field, the core's read and fallback, the per-link id, a
test that fails with the id constant back).

## 4. What keeps the development registration alive until approval

- **Real use, not walks.** The deletion rule counts usage, and a registration "only used for
  testing" in its first 30 days is deleted too. A server with one linked person reads Trakt at
  least hourly in the background (the trakt package's `doc.go`), so one linked person on a server
  that runs all day is daily use. Staging's links are walks; production's are use.
- **So, before 2027-01-03:** the owner's own Trakt account linked on production, and the invited
  beta tester linked on his. Both were linked long before this plan (the owner, 2026-12-26) and read
  hourly.
- **After approval** the Development app still needs use if links stay on it (§3's recommendation):
  staging's own links keep calling it daily. If every link moves to the Production app, the
  Development app may lapse without harm, as long as no release still ships its id.
- **The signal.** My Apps on trakt.tv shows the app; if it is gone, nothing in Orpheum says so
  except failed links (the card shows Trakt's refusal). The monthly provider review in orpheum-ops
  looks at it.

## 5. The owner's steps

1. Open `https://orpheum.cc/privacy` in a private window, signed out. It should show the Privacy
   page with its Trakt part. If it shows a sign-in instead, tell the lead before step 5: the
   privacy link needs another home.
2. ~~Link your Trakt account on production and ask the invited beta tester to link his, before
   2027-01-03.~~ Done long before this plan (the owner, 2026-12-26).
3. Answer the questions of §7, and tell the lead; the lead builds what you chose of §3 and of the
   notice (question 2) and ships it.
4. On trakt.tv, sign in as the app's owner, open **My Apps** (the developer panel), and check
   the account's email is current and a verified GitHub account is connected. On GitHub, open
   `github.com/trakt/trakt-api`, choose **Watch → All Activity**.
5. In **My Apps**, open the Orpheum app and choose **Request Production access**. Paste §2's
   description, the links (repository, website, privacy page, the notice's link from question 2),
   the expected users and use, and the other services. Leave redirect URIs empty. Ask for no client
   secret unless question 4 says otherwise. Submit.
6. When Trakt grants it, open the new **Production app** and give its **client id** to the lead
   (it is public, as the Development app's is).
7. The lead puts the Production id on staging and walks it: link, a scrobble, a refresh (Trakt's
   answer to the out-of-band redirect), a revoke, and an old Development link still working.
8. Once staging passes, the lead puts the id where you chose in question 1 (the discovery, or a
   release), and tells you which households must link again.
9. Mark this plan's Status as built, and note the date in trakt.md's Policy section.

## 6. Risks that stay after approval

- **One app for every household** (D610): a block on the Production app falls on all of them, and
  Trakt's policy forbids routing around a block with a person's own key. Trakt "can remove access
  at any time". §3's run-time id shortens an outage; it does not prevent one.
- **The app's information must stay true.** A change in what Orpheum reads or writes at Trakt is
  also a change to the information filed with Trakt (14 days to correct, then suspension). The
  monthly provider review in orpheum-ops checks it.
- **A person's connected-apps limit** at Trakt: a free account has a limit whose number was not
  found (trakt.md).

## 7. Open questions for the owner

1. **Where does the Production client id come from?** Recommended: shipped default plus the
   discovery's override, with the id recorded on each link (§3, C with A), built before the request
   is granted, so the switch needs no release and nobody links again until they choose. Otherwise:
   only swap the constant in the next release, and every linked person links again after updating.
2. **Where does the public notice live?** Recommended: a line in the repository's `README.md`
   ("Orpheum uses Trakt but is not endorsed or certified by Trakt."), public at once and needing no
   release, and the same line added to the Privacy page's Trakt part in the next release.
   Otherwise: a screenshot of the Trakt card hosted on orpheum-app.com.
3. **What number of users to declare?** Recommended: "under 50 monthly active users in 2027", the
   closed beta's size with room; Trakt reviews apps after they go live, so an honest small number
   is safer than a large one.
4. **Ask for a client secret?** Recommended: no. It would ship in public source, so it protects
   nothing; Trakt calls it deprecated; and the device flow, refresh and revoke work without one.
   Otherwise: ask, and hold it as the TMDB key is held (shipped, never printed, D194).
5. **When to file?** Recommended: after steps 1 and 2, and after the notice of question 2 is
   public, in the first days of 2027; before 2027-01-03 if the notice can be public by then.
