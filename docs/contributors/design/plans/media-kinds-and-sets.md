> **ABOUTME:** How media of every kind (films, series, audiobooks, podcasts, music) and the sets
> people make of them should appear to the person using Orpheum. Read before designing a new
> media kind, a set feature, or navigation that spans kinds. It describes the picture in the
> person's head, not the schema or the code.

# Media Kinds and Sets: The User's Picture

- **Status:** SKETCH — 2026-11-29, the owner's picture of where the product goes, from a brainstorm
  with an agent given only a high-level view of the project, taken over by the lead and corrected by
  the owner's answers of that day. Nothing here is decided, scheduled or built; its purpose is that
  the architecture can take these plans. A part that is settled gets a decision.
- **Scope:** concepts and presentation. Films and series stay as they are; they appear here only
  as the reference the newer kinds are measured against.
- **Not in scope:** schema, API and build order. Passages marked *Hint* suggest how something
  might be done, to make the behaviour concrete. They are illustrations, not decisions.
- **Related decisions:** D585 (audiobooks and podcasts are in scope), D160 (a collection produces
  a sequence).
- **Related plans:** [library-model.md](library-model.md) (where a Collection lives),
  [external-lists.md](external-lists.md) (a set authored elsewhere),
  [closed-beta.md](closed-beta.md) (music waits for the closed beta's end).

## 1. The idea

A person should be able to predict how a new kind of media behaves from the kinds they already
know. That works when every kind uses the same skeleton of screens and differs only in a small
number of answers.

The skeleton is: a **shelf** of things, a **page** for one thing with a list of what is inside
it, and a **player**.

## 2. What every kind answers

| Kind | On the shelf | Opens to | After this, plays | Keeps my place | Browse by |
| --- | --- | --- | --- | --- | --- |
| Films | film | the film | nothing | yes | title, genre |
| Series | series | seasons, episodes | next episode | per episode | title |
| Audiobooks | book | chapters | next chapter, stops at the end | one place per book | author, book series, narrator |
| Podcasts | show | episodes by date | my queue | per episode | show, new episodes |
| Music | album | tracks | next track, queue or shuffle | no | artist, album, genre, playlist |

Each kind keeps its native words (episode, chapter, track). People already know them. Only the
pattern is shared.

## 3. The distinctions underneath

The table's differences come from a few distinctions. These are the cognitive structure proper,
and a future kind should be placed by them before anything is built.

### 3.1 Things you get through, and things you return to

Films, series, books and podcasts are consumed once. They have a place, a finished state and a
reason to appear under "Continue".

Music is replayed. It has no place to keep and no finished state. It has recents, favourites,
playlists and shuffle instead.

This line decides more behaviour than picture versus sound does.

### 3.2 One thing, and a run of things

A film and a book are single things with parts inside them. A series and a podcast are runs,
where the question is "what's next?".

### 3.3 Runs in order, and runs by date

A series goes in sequence, and the app can work out what comes next. A podcast goes by date, and
the person decides what comes next. That is why podcasts have a queue.

Some podcasts are stories told in order and behave like series. A show should be able to be
either.

### 3.4 With a picture, and without

This distinction decides the player and where playback lives on screen (§7.3). It does not
decide the kind. A podcast can be video, and a concert is a film.

Sound leaves a person free to do something else, and a picture has to be watched (the owner,
2026-11-29). So what has a picture plays in the player and nowhere else.

## 4. Notes on each new kind

### 4.1 Audiobooks

- **A book is one thing, however its files are laid out.** One file with chapters and a folder of
  many files are the same book to the listener, with one timeline and one place.
- **Chapters are parts of the book, not episodes.** They are for moving around inside it.
- **A book series is a run of books.** It is a set that somebody else made (§5).
- **Listening is long and interrupted.** A book stays in progress for weeks. Resuming after a
  break wants a small step back. A sleep timer replaces "still watching?".
- **"Nearly finished" is measured in time, not percent.** A rule tuned for a two-hour film gives
  wrong answers for a thirty-hour book.

*Hint:* the chapter list could be derived from either embedded chapter marks or file boundaries,
so that nothing above it needs to know which layout a book has.

### 4.2 Podcasts

- **A podcast is files the person collected** (the owner, 2026-11-29; D585). Orpheum reads no
  feed and fetches nothing: fetching raises whether it may, and the product is for media a person
  already has. "New episodes" are the files a scan found since the person last looked.
- **The date leads.** It is read from the file's tags or its name. Season and episode numbers are optional and often absent, so an episode is
  identified by when it was published.
- **People skip.** Marking episodes played in bulk is ordinary use, not housekeeping.
- **The queue is the person's own.** It crosses shows and is arranged by hand.
- **Settings belong to the show.** Speed and how much to skip at the start are remembered per
  show.
- **Video podcasts are podcasts.** An episode may exist with a picture, without one, or both. A
  person switching between the two expects to keep their place.
- **Trailers and bonus episodes sit outside the run.**

*Hint:* an archived web video channel has the same shape as an episodic podcast, and could later
be the same kind under a different label.

### 4.3 Music

- **Music is far off** (the owner, 2026-11-29): a large undertaking, after the closed beta
  ([closed-beta.md](closed-beta.md)). It is here so that what is built before it leaves room.
- **Music has pages of its own**, even where a person plays it mostly from another app.
- **Artist comes first.** Music is the one kind where a grouping above the shelf is a level
  people navigate, not only a filter.
- **Nothing is ever "finished".** Play counts and recents take the place of watched marks.
- **Tracker modules and game music are music.** The album is the game or the music disk, the
  artist is the composer, and the platform is an extra way to browse.
- **Their quirks stay hidden.** One file may hold many tracks, and many tracks loop without
  end. The listener sees ordinary tracks of a sensible length.

## 5. Sets

### 5.1 What a set is

A set is a run in order that somebody made. Every film of one saga is a set. So is a franchise's
films and series together, in the story's order.

A set behaves like a series: one tile, a page with a list, and "after this" plays the next entry.

Kind and set are different axes. A kind is what something is. A set is how someone has arranged
things. A set may hold things of several kinds, so it does not belong to any kind's shelf.

### 5.2 Entries

- An entry may be a film, a whole series, a season, a single episode, or another set.
- An entry that is a series or a season stays live. Episodes added later appear in the set
  without anyone editing it.
- A set may list things the library does not hold. They show as absent, which helps when
  planning a marathon.

### 5.3 A set, and a run through it

The set is what is in it and in what order. A **run** is one journey through it, by one person
or by a group.

- A first run alone needs no ceremony. It follows from what the person has watched, and watching
  one member on its own counts.
- "Watch again from the start" begins a new run. Nothing has to be unmarked.
- A Watch Together party is a run that belongs to the group. It keeps its own place, even when
  some members have already seen what comes next.

Keeping these apart is what lets one set serve a solo binge, a rewatch and a party at once.

### 5.4 Where sets come from

- Supplied automatically, where a metadata source groups a franchise.
- Built by hand, by adding entries and putting them in order.
- Imported from a public list. This is the realistic source of any "canonical order".

### 5.5 The same idea under other names

- A book series is a set of books.
- A playlist is a set of tracks.
- A podcast queue is a personal set that empties as it plays.

People should meet these under their familiar names. That they are one idea underneath is for
the design to exploit, not for the person to learn.

## 6. Ways to browse

There are several ways to reach something, and each answers a different question:

| By | Question it answers |
| --- | --- |
| Kind | "I want to watch a film" or "I want to listen to a book" |
| Set | "I want to carry on with the marathon" |
| Library | "I want what is in the children's library" |
| Home | "I want to carry on with whatever I was in the middle of" |

A page for a kind shows only that kind. Sets have one home of their own. A member's page says
which sets it is part of and links to them, which makes a franchise visible without changing the
shelf.

The one pressure point is playlists. People look for them under music. A "Playlists" entry on
the music page can open the sets page filtered to music, which keeps the single home.

## 7. Navigation

### 7.1 The top bar

At phone width the bar has room for few destinations. Grouping by sense keeps it small:

- **Home.**
- **Watch**, which opens the kinds with a picture.
- **Listen**, which opens the kinds without one.
- **Sets and libraries**, as one entry listing both.

Status and modes (items needing action, Watch Together, casting) and the general menu are a
separate group and keep their places.

### 7.2 Inside Watch and Listen

- Each opens on the kind the person used last, with a switch between its kinds at the top of the
  page. The common case stays one press.
- A group with one kind needs no switch. A group with none is not shown.
- The switch has room for words, so the kinds do not rely on icons alone.

### 7.3 The playing strip

- Whatever has no picture plays in a strip that stays at the foot of the page while
  the person browses.
- It appears only then. A playing video and the cast page are already the player, so the strip is
  absent there.
- One thing plays at a time. Starting a video pauses the sound and keeps its place.
- Pressing the strip opens the full player for that kind.
- A video is never sent to the strip (the owner, 2026-11-29; §3.4).

### 7.4 Home

- "Continue watching" and "Continue listening" are separate rows. The situations differ, and a
  book stays in progress far longer than a film.
- A run through a set appears in them like anything else.
- Music does not appear under "Continue". It has its own recents.

## 8. Open questions

- **Words.** "Set" is this document's word. "Collection" and "playlist" are the ones people know
  from other apps. Which appears on screen, and whether it differs between Watch and Listen, is
  not settled.
- **Who a set belongs to.** One person, or the household. Runs always belong to a person or a
  group.
- **A place belongs to the thing, or is worked out from its files' places.** A place is kept per
  file, by decision (D157: two copies may not share a timeline), and Continue Watching already
  works one place out for a film in two copies. Whether a book in many files and a podcast episode
  held as both sound and video are read the same way, or are D157's exception, is the owner's.
- **What "after this" means in a set of live entries.** A set may hold a series that grows, inside
  another set: a set must not come to hold itself, and episodes added behind a run's place need a
  rule.
- **A library seen from several kinds.** A children's library may hold films and audio stories.
  How it appears under Watch and Listen needs an answer.
- **Later kinds.** Courses, concerts, radio plays and archived web video seem to fit the
  distinctions in §3 without new ones. Reading (ebooks, comics) would be a further sense beside
  Watch and Listen.

## 9. When the interface changes

Nothing in §7 is built ahead of the kinds (the owner, 2026-11-29). The bar and Home change when a
kind without a picture arrives, and the phone's width, where room is least, leads that design.
Sets need none of it: they arrive in the interface as it is.

## 10. Against the design today

From the audit of the store, the API, the scanner and the player against this note (2026-11-29,
[media-kinds-audit-2026-11-29](../research/media-kinds-audit-2026-11-29.md)). Its verdict: the design takes the later kinds
and sets, and little is dear to add later because of the data kept; the costs are in code and
screens.

- **Holds:** an ordered run of works (`sequence`, `ordering`, `position`, whose places are a
  season's episodes or a disc's tracks); watched kept per work, so one thing in two forms has one
  mark; every finished play kept in the play log and counted when its file goes
  (`purged_watching`), so play counts and past runs can be worked out; and the closed lists of
  kinds, which widen in place at any size (standards: sql.md), by a step the migration runner
  must first learn.
- **Cheap now, dear later:**
  1. Code takes a work to sit in one series: one row answers where an episode is, and Up Next,
     Previous and Next, Home's Next Up and Watch Together's end build on it. The first set makes
     it wrong, and each feature copying it (the info page's Previous and Next is the next)
     enlarges the mend.
  2. The API's words, while every client is the core's own build: Continue Watching says "movie"
     where the rest says "film", Up Next's field is `episode`, and Home takes no kind.
  3. D157 against §8's place of a thing: a rule over the files' places is cheap at any time; a
     table of places is dear once places must be turned into it by guessing.
- **Not there, and code alone:** a file with no picture that needs converting fails (chunks are cut
  at the picture's keyframes); sound files are not scanned; a work of several files
  (`part_index`) is never written; no run is kept, so a finished series offers nothing next;
  "finished" is one share of the length for every kind; the player is rebuilt with each page, so a
  strip that keeps playing moves playback above the pages; and a Watch Together group lives in
  memory alone.

## 11. Settled by the owner on the audit's questions (2026-11-29)

These overrule the sections above where they differ.

1. **A place stays a file's (D157), and what a thing is made of is the scanner's matter.** Any
   thing may be made of several files as a detail: a film's folder holding a disc's `VIDEO_TS`
   and its video files is one film, as a book in parts is one book. A film is one file today;
   several would be a change to the scanner, not to the schema. Several instances of one film
   are told apart as they are today, by edition, resolution and the rest, and stay one film on
   the shelf with its files behind it. Where the scanner does not see that two things are one (a
   disc's dump beside a single file, say), that is best effort: the server may mark a suspected
   duplicate, and the person puts it right in the file system, not in the app. So no place is
   kept for "the thing", and §4.2's place carried between a podcast's sound and its video is not
   promised.
2. **A file with no picture in a video library is a problem shown to the admin, and is not
   browsed.** The reverse is allowed: a video in a sound library is listened to (a concert's film).
3. **A set is its own entry in Continue Watching**, its poster made of up to four of its members'.
   A video partly watched by itself and partly watched in a set are two things there, each with
   its place: the video's poster and the set's. This overrules §5.3's "watching one member on its
   own counts". The lead's reading: a run through a set keeps places of its own, which the place
   per person and file cannot hold, so sets add a store of a run's places; nothing changes before
   them. "After this" follows from what was opened: the set's entry plays on through the set, the
   video's own page through its series.
4. **A Watch Together group keeps no run.** Each person signed in is watching, so each one's own
   progress moves, as today; nothing is kept for the group, and whoever hosts again has their own
   progress from the last time. This overrules §5.3's run that belongs to the group.
5. **"Watch again from the start" comes before sets**, as the first use of a run, after the closed
   beta.
6. **A book's and a podcast's details are the files' own**, their tags and names, until a better
   source is found.

