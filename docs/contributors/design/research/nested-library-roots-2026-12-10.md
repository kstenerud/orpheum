# One library's folder inside another's: what other servers do, and the owner's proposal (2026-12-10)

History, not a specification. It proposes; the owner decides. Today's rule is D363: libraries may
overlap, and a file is in every library covering one of its places.

## The owner's proposal

"My gut tells me that we should allow multiple roots per library, but not allow a library root to exist
inside of another library's root. However, we must allow for admins who change their mind about what
goes in what library, and also support the many weird ways they'll structure their filesystems."

1. A library can have several roots.
2. No library has a root identical to another library's.
3. Where a path inside a library's root is the root of another library, what is under it belongs to the
   other library: the deepest root owns.

His example: a film library at a folder holding every film; the children's films in a folder beneath
it; later a second library made at that inner folder for parental controls. The system warns that this
takes films from the first library, he confirms, and the first goes on showing everything else.

## What other servers do

Read on the web by an agent on 2026-12-10. No vendor documents the nested case; nearly all of it is
users' and forum staff's reports. Each line says which.

- **Plex.** Allows it, no warning found. Each library is its own database: a folder in two libraries is
  two sets of entries, scanned through both roots, and shows twice in Continue Watching (users:
  forums.plex.tv/t/nested-libraries-and-duplicate-continue-watching-items/575370). Overlapping music
  folders mis-file artists (users). Several roots in one library are one library (users). For children,
  the documented route is labels and rating limits per shared user, not a library
  (support.plex.tv/articles/204232573-restricting-the-shares/).
- **Jellyfin.** Not documented. Forum contributors say a folder cannot be in two libraries and nesting
  is unsupported; one report of a nested library logging "Found duplicate path" and emptying its
  parent library (users: forum.jellyfin.org). Which library gets the inner videos: not verified. For
  children: a maximum rating, tags allowed or blocked, access by library; some users build a library
  of symlinks as a whitelist.
- **Emby.** Not documented. Forum contributors: "You can not have subfolder of any library be part of
  another library", the parent absorbing the media and the inner library showing empty; an Emby team
  member named nesting the likely cause of an empty folder
  (emby.media/community/topic/101295-folder-turns-up-empty). Advice: add each folder on its own, never
  the parent. For children: one library with access by folder for each user.
- **Kodi.** Its wiki says never to put one media class's source in a subfolder of another's
  (kodi.wiki/view/Set_content_and_scan, read as search excerpts only). A folder's content can be set
  apart from its source's, and "Exclude path from library updates" skips a folder and what is under it
  (users). Whether an inner folder's setting takes its videos from the parent's scan: not verified.
- **Infuse.** The same share added twice duplicates the library (users). Nesting: not verified.

So: none refuses it cleanly, none defines it, and where it is allowed it duplicates or empties a
library. None was found that gives the inner root's contents to the inner library alone, which is the
owner's rule; Emby is reported to do the reverse. The others answer the children's case with ratings,
tags or access by folder, which Orpheum's design for parental controls
([profiles-pins-parental-controls.md](../plans/profiles-pins-parental-controls.md)) should weigh
beside a library.

## Holes in the proposal, the lead's reading

1. Making an inner library takes its videos from everyone who has the outer library and not the new
   one. The warning should name who loses what, and offer the new library to those who have the outer.
2. Removing an inner library gives its videos back to the outer one, and so to everyone who has that:
   a folder carved out to hide it is shown again. The same warning, the other way.
3. One file found at two places (D363 §2) can still be in two libraries. The rule ends overlap by
   path, not by copy, so a list still shows an item once by the means D363 §6 built.
4. One directory reached by two paths (a bind mount, a linked tree, a pool beside its branch, a share
   on two nodes) is not seen as overlap; it falls under 3.
5. A root inside one series' or one film's folder splits the item between two libraries. Proposed: a
   warning, not a refusal.
6. An inner library of another kind files its videos anew; a person's watched state and position must
   follow the file. Not checked.
7. A library's root inside another's root that is inside the first's again. The rule holds; whether
   it is allowed is the owner's.
8. "No identical roots" wants one action that moves a root from a library to another.
9. Installs with overlap today resolve by the rule at the upgrade; two libraries with one identical
   root need a choice. Whether production or staging has either: not checked.

Smaller: carved-out videos keep the date they were added; an outer library made second takes nothing
and should say so; the node watches the outer tree once and the core sends each change to the library
owning its place.

It would be a decision amending D363 §1 and §4 and D664 §4.

## The owner's rulings on the holes (2026-12-10)

1. "This is by design. The admin can add access to the Kids Movies library to the adult role(s) in the
   household. I don't think we need to warn too loudly about this since the admin is making a new
   library, which means that he'll also need to set up role's access controls for it, same as always."
2. "This needs a louder warning, since it indirectly increases access."
3. "Correct."
4. "Yes, this will always be a risk if people bind mount in weird ways. We can't (and shouldn't) try to
   second-guess them."
5. "Yes, this is 99.9% of the time going to be a mistake, so warn loudly but allow, and don't try to
   compensate for it because it's so niche."
6. "This is fine, but we also want to warn if the type is changing because someone might forget to set
   the type."
7. "We allow it. It works under our model, so if they want that they get it."
8. "What data model would make the root assignment just a few entries in a database? My thoughts are:
   If a file is no longer covered by a library, it can just stay in the db since we're not deleting
   entries anyway. As for the cache, the file's cache data becomes eviction-eligible after a time (say,
   1 day). Eviction eligibility is a date in the cache db. If the file once again falls under a
   library, its cache removes the eviction eligibility, and everything else carries on."
9. "I'm hoping that none of the beta testers have done that. We can make it balk and explain in the
   warnings page that they need to resolve the issue before those libraries can be shown again."

The lead's answer to 8, from the schema as it stands: the model is that already. `library_root`
(library, node, path, retired or not) is the only record of what a library covers; `place` is a node
and a path; nothing stores a file's library (D363 §4), and a file no library covers stays as it was,
its work cancelled (D363 §10, `retire.go`). The rule changes what is worked out from those rows, a
place's one library being the live root with the longest path at or above it on its node, and adds one
constraint, a live root's node and path unique among all libraries. Giving a root to another library is
one row. To read before the decision is drafted: where lists work coverage out today and what the
longest-prefix rule costs there; and how the cache keeps what it holds, to place the eviction date.
