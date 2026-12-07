# What the interface shows an admin of other people's watching (2026-12-08)

An audit for D643 ("I don't want to give admins tools via the UI to spy on users"; the log
stays). Read from the code, the web app and the core's API; nothing was walked. Each row is
admin-only. **Status: findings for the owner; nothing here is decided or built.**

## Goes with Now playing (D643)

- `GET /system`'s first read carries a copy of the Now playing list among its sections
  (`internal/core/api/page_sections.go`), and the System page links the section
  (`web/apps/web/src/system.tsx`).

## Shows something of a named person

| # | Where | What it shows | How direct |
| --- | --- | --- | --- |
| 1 | `GET /users`; the Users list's status column | each person's "Watched N ago" | when, not what |
| 2 | `GET /users/{id}` (`WatchStatsBody`); the person page's header | hours watched, titles watched, the last watch's date | how much and when, not what |
| 3 | `GET /problem-reports/{id}?form=full`; the download on the System page | the reporter's item, file, position and page, which they chose to send; and the server's recent log, whose play lines carry user, device and file, so other people's recent plays | direct for others, through the log |
| 4 | `GET /problem-reports` | the reporter's name, their words, a suggested sound offset naming a file | a name beside a file they played |
| 7 | `GET /users/{id}/devices`; the person page's devices | device names, platforms, last-used times | activity only |

## Names no person, but a file and a time

| # | Where | What it shows |
| --- | --- | --- |
| 5 | `GET /jobs`; the Jobs page | jobs a play caused (chunks "a player is waiting for", a subtitle "a person fetched"), with the item or file and when; finished jobs stay listed |
| 6 | `GET /failed-files`; the failed files page | play failures with the file's path and first and last time |
| 8 | `GET /system/resource-use` | the most playbacks at once, by hour |
| 9 | `GET /unknown-failures` | failed work's subject as an item or file, with times |

## Clean

Watch Together sessions (the host alone reads one; no admin list), `/me/casts`, `/me/trakt*`,
watched, Home and Up next (one's own only; no operation takes a user for positions or history),
needs attention and filing reports (library facts), stranger problems (no account, no file).
Settings holds the log's level; the interface has no log viewer, and the problem report's
download is the one way the log reaches it.

## Not determined

How long finished jobs stay listed; whether the full problem report writes names for the log's
user ids; whether an item's or file's page shows an admin a play count.
