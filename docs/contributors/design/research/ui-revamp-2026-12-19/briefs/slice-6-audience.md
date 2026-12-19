# Slice 6: cut to the audience

**Goal:** a viewer never sees codecs, paths, raw errors or debug tools; an admin finds admin things
in one place; a developer asks for diagnostics per device.

- **Rulings:** R4, R70–R72.
- **Mockups:** row A (the title page: credits, not codecs).
- **Depends on:** slices 2 and 3 (the surfaces the debug tools leave must exist).

## Build

1. Title page: synopsis, top 8 of the cast, "All cast and crew"; file details, fix
   identification and file information in an admin-only ⋮.
2. The "may be identified incorrectly" badge for admins only.
3. Viewer errors in plain words with one action; the raw text kept for the Debug drawer.
4. Server › Developer: the debug switch, admin-only and per device. It may be one small page
   under Server; the rest of the admin pages are out of scope.
5. DebugDrawer holding the Mb/s overlay, the cast log, the drop-connection tools and the Together
   roster, reachable only with the switch on.

## Delete

The debug toggle on `/account`; "How it plays" and Mb/s on viewer surfaces; the inline debug tools
in the player and the cast picker; the raw microphone error text for viewers.

## Tests

- As a viewer: no file details, codec, path, Mb/s or raw error text on the title page, player,
  remote or sheet.
- The debug switch is not offered to a viewer, and is per device.

## Done when

A viewer walk of Home → title → player → cast → Watch Together shows none of the cut items, and
the same walk as an admin with the switch on finds them all in the Debug drawer and the ⋮.
