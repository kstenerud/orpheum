> **ABOUTME:** The plan for Trakt: each person links their own Trakt account, their plays are
> sent to it, and what they watched there marks what is here, also what is added later.

# Trakt

- **Status:** SKETCH. Decided to be built within the next few batches
  ([D610](../../decisions/working-notes.md)); the stages and the rules are here, the questions
  at the end are the owner's, and nothing is built.
- **Depends on:** [play-state.md](play-state.md) (what a play and a watched mark are),
  [identification.md](identification.md) (the ids an item is matched by)
- **Research:** [trakt-support-2026-12-02.md](../research/trakt-support-2026-12-02.md).

## What a person meets

1. **Link.** In their own settings, Trakt: a code and trakt.tv's address to type it at. Once
   linked, the card names the Trakt account, says what is sent, and offers *Bring in what I
   watched before* and *Unlink*. The line Trakt asks for is shown there: Orpheum uses Trakt but
   is not endorsed or certified by Trakt.
2. **Watch.** A film or an episode played here, on any device, appears at Trakt as it plays and
   as watched when it is finished.
3. **Elsewhere.** What they mark watched at Trakt (a film seen at the cinema) is watched here
   too: within the hour for what the library has, and as it is added for what comes later.

## The stages

| Stage | What | Needs first |
| --- | --- | --- |
| a | Link: the `trakt` provider and its client, the device-code flow, refresh, revoke; a token per person, sealed; the settings card | the project's Trakt app and the privacy page (the owner's) |
| b | Plays out: a scrobble at start, pause, seek and stop, by the item's own ids; a queue while Trakt is down | a |
| c | Watched in: Trakt's watched, history and resume points, on a schedule and as each item is added | a, and the play count |

Two-way sync (an unmark sent either way), ratings, the watchlist and lists are not in this plan.

## The rules, each from what went wrong elsewhere

The evidence for each is in the research, by issue number.

1. Each person links their own account; no admin does it for them.
2. A scrobble is sent on a change of state only, never for each progress report.
3. The import needs no setting up: a scheduled job that first asks Trakt whether anything
   changed, and a match of each item as it is added to the library.
4. An item is matched by its own ids, each episode's included, never by season and episode
   numbers. An item with no id Trakt accepts is not sent and not matched.
5. An import only adds: it never unmarks here. Orpheum never removes anything at Trakt.
6. The later of two dates wins, for a watched mark and for a resume point.
7. An import causes no scrobble, and nothing Trakt already has is sent again.
8. Every list Trakt returns is read to its last page.
9. Refreshing a person's token happens one at a time: Trakt's refresh tokens are single-use.

## The play count

Decided to be added to Orpheum (D610 §4); Trakt counts each watch, and Orpheum keeps only the
latest. Proposed, for the owner's approval:

- **Where:** a count on a person's watched mark of a title (`work_watched`), beside the date.
- **What counts:** each play that reaches the point where Orpheum marks it watched counts one. A
  mark by hand of something unwatched makes it one; a mark by hand of something already watched
  changes nothing. Marking unwatched sets it to zero.
- **From Trakt:** the higher of the two counts is kept, as Jellyfin's plugin does.
- **Shown:** on the title's page, "Watched 3 times", only from two.

## For the owner

1. Is it each person's own choice to link, with an admin's switch to turn Trakt off for the
   whole server? Recommended: yes to both.
2. What is sent: recommended films and episodes only; never extras or other videos, never an
   unattended play, never a restricted role's.
3. Watch Together: recommended that a member's own linked account scrobbles their own part, and
   a guest by link sends nothing.
4. Does a mark made by hand here go to Trakt as a watch? Recommended: yes, dated when it was
   marked, since the import brings the same the other way.
5. The play count as proposed above?
6. Which batch.
