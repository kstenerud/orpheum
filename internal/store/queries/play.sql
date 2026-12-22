-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Play state (schema.md; play-state.md, D165, D217 section 7): the guarded position, the log of
-- state changes, and the watched spans.

-- name: GetPlayPosition :one
-- A person's position in a file, and the latest of their marks by hand of the titles it is filed as,
-- 0 for none: a position watched at or before it is not where the file resumes (D370 section 4); and
-- whether they watched any of those titles, in which a position is partway only short of both its
-- finishes (D641).
SELECT play_position.position_ms, play_position.report_seq, play_position.device_id, play_position.updated_at_ms,
  play_position.position_read_at_ms,
  CAST(coalesce((
    SELECT max(work_watched.marked_at_ms) FROM file_filing
    CROSS JOIN version ON version.id = file_filing.version_id
    CROSS JOIN work_watched ON work_watched.user_id = play_position.user_id
      AND work_watched.work_id = version.work_id
    WHERE file_filing.file_id = play_position.file_id), 0) AS INTEGER) AS marked_at_ms,
  CAST(EXISTS (
    SELECT 1 FROM file_filing
    CROSS JOIN version ON version.id = file_filing.version_id
    CROSS JOIN work_watched ON work_watched.user_id = play_position.user_id
      AND work_watched.work_id = version.work_id AND work_watched.watched_at_ms IS NOT NULL
    WHERE file_filing.file_id = play_position.file_id) AS INTEGER) AS is_title_watched
FROM play_position
WHERE play_position.user_id = sqlc.arg(user_id) AND play_position.file_id = sqlc.arg(file_id);

-- name: MovePlayPosition :exec
-- The guard: a report moves the position only when the watching it describes is later than the
-- watching that set it, wherever each report came from and whenever it arrived.
INSERT INTO play_position (user_id, file_id, position_ms, report_seq, device_id, updated_at_ms, position_read_at_ms)
VALUES (sqlc.arg(user_id), sqlc.arg(file_id), sqlc.arg(position_ms), sqlc.arg(report_seq), sqlc.arg(device_id),
  sqlc.arg(updated_at_ms), sqlc.arg(position_read_at_ms))
ON CONFLICT (user_id, file_id) DO UPDATE SET
  position_ms = excluded.position_ms, report_seq = excluded.report_seq, device_id = excluded.device_id,
  updated_at_ms = excluded.updated_at_ms, position_read_at_ms = excluded.position_read_at_ms
WHERE excluded.position_read_at_ms > play_position.position_read_at_ms;

-- name: InsertPlayEvent :exec
INSERT INTO play_event (user_id, file_id, device_id, kind, position_ms, happened_at_ms, happened_mono_ms)
VALUES (sqlc.arg(user_id), sqlc.arg(file_id), sqlc.arg(device_id), sqlc.arg(kind), sqlc.arg(position_ms),
  sqlc.arg(happened_at_ms), sqlc.arg(happened_mono_ms));

-- name: InsertPlaySpan :exec
INSERT INTO play_span (user_id, file_id, device_id, from_position_ms, to_position_ms, started_at_ms, ended_at_ms, is_unattended)
VALUES (sqlc.arg(user_id), sqlc.arg(file_id), sqlc.arg(device_id), sqlc.arg(from_position_ms),
  sqlc.arg(to_position_ms), sqlc.arg(started_at_ms), sqlc.arg(ended_at_ms), sqlc.arg(is_unattended));

-- name: ListPlaySpansOfFile :many
-- A person's watching of one file, in the order it happened.
SELECT from_position_ms, to_position_ms, started_at_ms, ended_at_ms, device_id, is_unattended
FROM play_span
WHERE user_id = sqlc.arg(user_id) AND file_id = sqlc.arg(file_id)
ORDER BY started_at_ms, id;

-- name: ListPlayEventsOfFile :many
-- A person's changes of play state in one file, in the order they happened.
SELECT kind, position_ms, happened_at_ms, device_id
FROM play_event
WHERE user_id = sqlc.arg(user_id) AND file_id = sqlc.arg(file_id)
ORDER BY happened_at_ms, id;

-- name: ListRecentPlayPositions :many
-- A person's positions in live files of live films, episodes and other videos (D349), most recent
-- watching first, with each file's length where its probe knows it and when its work was last hidden:
-- what Continue Watching is chosen from, with when the person last marked its title by hand, before
-- which a position does not count (D370 section 4), and when they watched it, 0 for never: in a
-- watched title a position is partway only short of both its finishes (D641). Extras are left out
-- (D162). A position is the file's, at
-- whichever place it was played (D363 section 10): it shows with each title a library the person
-- reaches lists the file in, named by the first of its places they reach (section 8). Played here
-- only, it leaves out a position taken from the person's Trakt, which no report numbered: a report's
-- number starts at 1, and a resume point taken is kept as 0 (KeepResumeFromTrakt).
SELECT play_position.file_id, play_position.position_ms, play_position.position_read_at_ms,
  CAST(coalesce((SELECT file_probe.duration_ms FROM file_probe WHERE file_probe.file_id = own.file_id), 0) AS INTEGER)
    AS duration_ms,
  CAST((
    SELECT place.path FROM version_library CROSS JOIN place ON place.id = version_library.place_id
    WHERE version_library.version_id = version.id AND version_library.file_id = own.file_id
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
    ORDER BY place.id <> place.file_id, place.first_seen_at_ms, place.id LIMIT 1) AS TEXT) AS path,
  work.id AS work_id, work.kind, item.year, item_text.name, item_hidden.hidden_at_ms, work_watched.marked_at_ms,
  work_watched.watched_at_ms
FROM play_position
JOIN file_place AS own ON own.file_id = play_position.file_id
JOIN file_filing ON file_filing.file_id = own.file_id
JOIN version ON version.id = file_filing.version_id AND version.removed_at_ms IS NULL
JOIN work ON work.id = version.work_id AND work.kind IN ('movie', 'episode', 'other')
JOIN item ON item.id = work.id AND item.removed_at_ms IS NULL
LEFT JOIN item_text ON item_text.item_id = work.id AND item_text.is_original = 1
LEFT JOIN item_hidden ON item_hidden.user_id = play_position.user_id AND item_hidden.item_id = work.id
LEFT JOIN work_watched ON work_watched.user_id = play_position.user_id AND work_watched.work_id = work.id
WHERE play_position.user_id = sqlc.arg(user_id)
  AND (CAST(sqlc.arg(is_played_here_only) AS INTEGER) = 0 OR play_position.report_seq > 0)
  AND EXISTS (
    SELECT 1 FROM version_library WHERE version_library.version_id = version.id
      AND version_library.file_id = own.file_id
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT)))))
ORDER BY play_position.position_read_at_ms DESC
LIMIT sqlc.arg(max_rows);

-- name: ListWorksPlayPositions :many
-- A person's positions in the live files of some titles, most recent watching first, with each
-- file's length where its probe knows it and when its title was last hidden: as
-- ListRecentPlayPositions has them, for a list's films' progress; the page's titles drive, by CROSS JOIN.
-- Each has its file, whose credits say where it is finished (D615), and when its title was watched
-- (D641).
SELECT version.work_id, play_position.file_id, play_position.position_ms, play_position.position_read_at_ms,
  CAST(coalesce((SELECT file_probe.duration_ms FROM file_probe WHERE file_probe.file_id = own.file_id), 0) AS INTEGER)
    AS duration_ms,
  item_hidden.hidden_at_ms, work_watched.marked_at_ms, work_watched.watched_at_ms
FROM json_each(CAST(sqlc.arg(work_ids_json) AS TEXT)) AS listed
CROSS JOIN version ON version.work_id = listed.value AND version.removed_at_ms IS NULL
CROSS JOIN file_filing ON file_filing.version_id = version.id
CROSS JOIN file_place AS own ON own.file_id = file_filing.file_id
CROSS JOIN play_position ON play_position.user_id = sqlc.arg(user_id) AND play_position.file_id = own.file_id
LEFT JOIN item_hidden ON item_hidden.user_id = play_position.user_id AND item_hidden.item_id = version.work_id
LEFT JOIN work_watched ON work_watched.user_id = play_position.user_id AND work_watched.work_id = version.work_id
ORDER BY play_position.position_read_at_ms DESC;

-- name: HideProgress :exec
-- A work hidden from Continue Watching until it next has activity (D188): not a completion.
INSERT INTO item_hidden (user_id, item_id, hidden_at_ms) VALUES (sqlc.arg(user_id), sqlc.arg(item_id), sqlc.arg(hidden_at_ms))
ON CONFLICT (user_id, item_id) DO UPDATE SET hidden_at_ms = excluded.hidden_at_ms
-- Only when it changes something (D303, DL9).
WHERE (item_hidden.hidden_at_ms) IS NOT (excluded.hidden_at_ms);

-- name: UnhideProgress :exec
DELETE FROM item_hidden WHERE user_id = sqlc.arg(user_id) AND item_id = sqlc.arg(item_id);

-- A title merged into another (D173) gives it each person's hiding, as it gives its versions, the
-- later where both were hidden. Each is found by person, a household's handful, and its key: no
-- index of item_hidden leads with the item.

-- name: MoveProgressHidesToItem :exec
INSERT INTO item_hidden (user_id, item_id, hidden_at_ms)
SELECT hidden.user_id, sqlc.arg(to_item), hidden.hidden_at_ms
FROM user CROSS JOIN item_hidden AS hidden ON hidden.user_id = user.id AND hidden.item_id = sqlc.arg(from_item)
WHERE true
ON CONFLICT (user_id, item_id) DO UPDATE SET hidden_at_ms = excluded.hidden_at_ms
-- Only when it changes something (D303, DL9): the merged title's hiding was the later.
WHERE excluded.hidden_at_ms > item_hidden.hidden_at_ms;

-- name: DeleteProgressHidesOfItem :exec
DELETE FROM item_hidden WHERE item_id = sqlc.arg(item_id) AND user_id IN (SELECT id FROM user);

-- A removed person's own watching goes with them (D173 section 4.6).

-- name: DeletePlaySpansOfUser :exec
DELETE FROM play_span WHERE user_id = sqlc.arg(user_id);

-- name: DeletePlayEventsOfUser :exec
DELETE FROM play_event WHERE user_id = sqlc.arg(user_id);

-- name: DeletePlayPositionsOfUser :exec
DELETE FROM play_position WHERE user_id = sqlc.arg(user_id);

-- name: DeleteProgressHidesOfUser :exec
DELETE FROM item_hidden WHERE user_id = sqlc.arg(user_id);

-- name: DeleteWorksWatchedOfUser :exec
DELETE FROM work_watched WHERE user_id = sqlc.arg(user_id);

-- A removed file deleted past its keeping leaves what was watched of it on its version (D306
-- section 8), a film's or an episode's before an other video's (D363 section 5): how often each person
-- finished it and how long they watched, added to what earlier deleted files of the version left.

-- name: FoldWatchingOfPurgedFiles :exec
INSERT INTO purged_watching (user_id, version_id, completed_count, watched_ms, last_watched_at_ms)
SELECT watching.user_id, primary_filing.version_id, sum(watching.completed), sum(watching.watched_ms),
  max(watching.happened_at_ms)
FROM (
  SELECT play_span.user_id, play_span.file_id, 0 AS completed,
    play_span.ended_at_ms - play_span.started_at_ms AS watched_ms, play_span.ended_at_ms AS happened_at_ms
  FROM play_span
  WHERE play_span.file_id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT)))
  UNION ALL
  SELECT play_event.user_id, play_event.file_id, 1, 0, play_event.happened_at_ms
  FROM play_event
  WHERE play_event.kind = 'completed'
    AND play_event.file_id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT)))
) AS watching
JOIN file_filing AS primary_filing ON primary_filing.file_id = watching.file_id AND primary_filing.version_id = (
    SELECT file_filing.version_id FROM file_filing WHERE file_filing.file_id = watching.file_id AND file_filing.version_id IS NOT NULL
    ORDER BY file_filing.library_kind = 'other', file_filing.library_kind LIMIT 1)
WHERE primary_filing.version_id IS NOT NULL
GROUP BY watching.user_id, primary_filing.version_id
ON CONFLICT (user_id, version_id) DO UPDATE SET
  completed_count = purged_watching.completed_count + excluded.completed_count,
  watched_ms = purged_watching.watched_ms + excluded.watched_ms,
  last_watched_at_ms = max(purged_watching.last_watched_at_ms, excluded.last_watched_at_ms)
-- Only when it adds something (D303, DL9).
WHERE excluded.completed_count > 0 OR excluded.watched_ms > 0
  OR excluded.last_watched_at_ms > purged_watching.last_watched_at_ms;

-- name: DeletePlaySpansOfPurgedFiles :exec
DELETE FROM play_span WHERE file_id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT)));

-- name: DeletePlayEventsOfPurgedFiles :exec
DELETE FROM play_event WHERE file_id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT)));

-- name: DeletePlayPositionsOfPurgedFiles :exec
DELETE FROM play_position WHERE file_id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT)));

-- name: DeletePurgedWatchingOfUser :exec
-- A removed person's watching of deleted files goes with them too (D305 section 1).
DELETE FROM purged_watching WHERE user_id = sqlc.arg(user_id);

-- name: ListWatchedLiveFiles :many
-- The live files of live films, episodes and other videos anyone has a position in, with their titles: what a
-- person has shown interest in by watching it, whose work keeps the rung above the background
-- (D324).
SELECT DISTINCT play_position.file_id, work.id AS work_id
FROM play_position
JOIN file_place AS own ON own.file_id = play_position.file_id
JOIN file_filing ON file_filing.file_id = own.file_id
JOIN version ON version.id = file_filing.version_id AND version.removed_at_ms IS NULL
JOIN work ON work.id = version.work_id AND work.kind IN ('movie', 'episode', 'other')
JOIN item ON item.id = work.id AND item.removed_at_ms IS NULL
ORDER BY play_position.file_id;

-- A file confirmed to be a copy of another (D363 section 2) is that file's place: what anyone watched
-- of it is the file's, a person's position the later of the two.

-- name: MovePlayPositionsToFile :exec
INSERT INTO play_position (user_id, file_id, position_ms, report_seq, device_id, updated_at_ms, position_read_at_ms)
SELECT user_id, sqlc.arg(to_file), position_ms, report_seq, device_id, updated_at_ms, position_read_at_ms
FROM play_position WHERE play_position.file_id = sqlc.arg(from_file)
ON CONFLICT (user_id, file_id) DO UPDATE SET position_ms = excluded.position_ms, report_seq = excluded.report_seq,
  device_id = excluded.device_id, updated_at_ms = excluded.updated_at_ms, position_read_at_ms = excluded.position_read_at_ms
-- Only when it changes something (D303, DL9): the copy's position was the later.
WHERE excluded.position_read_at_ms > play_position.position_read_at_ms;

-- name: DeletePlayPositionsOfFile :exec
DELETE FROM play_position WHERE file_id = sqlc.arg(file_id);

-- name: MovePlayEventsToFile :exec
UPDATE play_event SET file_id = sqlc.arg(to_file) WHERE file_id = sqlc.arg(from_file);

-- name: MovePlaySpansToFile :exec
UPDATE play_span SET file_id = sqlc.arg(to_file) WHERE file_id = sqlc.arg(from_file);

-- Whether a person has watched a title (D370): kept per person and per title, set by playing one of
-- its files to its finish and by hand, and a mark by hand a fresh start for where it resumes.

-- name: GetFileDuration :one
-- How long a file plays, where its probe knows it: whether a position finished it (D370 section 1).
SELECT duration_ms FROM file_probe WHERE file_id = sqlc.arg(file_id);

-- name: MarkWatchedByPlay :many
-- A person played a file to its finish (D370 section 1): each film, episode or other video it is filed
-- as becomes watched, unless it already is, and gains a play, once a playback (D622 section 6): not
-- a title holding a live play by Orpheum's clock (by playing, by hand or carried; never one from
-- Trakt, whose time is Trakt's, section 10) made since this playback started. Never over a later
-- mark by hand. It answers the titles it counted a watch of, each of which the caller gives one more
-- play; a title already watched is answered by touching its row, which keeps its times.
INSERT INTO work_watched (user_id, work_id, watched_at_ms)
SELECT DISTINCT CAST(sqlc.arg(user_id) AS INTEGER), version.work_id, CAST(sqlc.arg(watched_at_ms) AS INTEGER)
FROM file_filing
CROSS JOIN version ON version.id = file_filing.version_id AND version.removed_at_ms IS NULL
CROSS JOIN work ON work.id = version.work_id AND work.kind IN ('movie', 'episode', 'other')
WHERE file_filing.file_id = sqlc.arg(file_id)
  -- Once a playback: not a title that gained a play since this playback started.
  AND NOT EXISTS (
    SELECT 1 FROM live_work_play AS counted
    WHERE counted.user_id = sqlc.arg(user_id) AND counted.work_id = version.work_id AND counted.how != 'trakt'
      AND counted.played_at_ms >= CAST(sqlc.arg(playback_started_at_ms) AS INTEGER))
ON CONFLICT (user_id, work_id) DO UPDATE SET watched_at_ms = coalesce(work_watched.watched_at_ms, excluded.watched_at_ms)
-- Never over a later mark by hand.
WHERE work_watched.marked_at_ms IS NULL OR work_watched.marked_at_ms < excluded.watched_at_ms
RETURNING work_id;

-- name: MarkWorksWatched :exec
-- A person marks titles watched by hand (D370 section 4): watched from now unless they were already,
-- and marked now, so the positions watched before it are no longer where they resume. Its plays
-- are the caller's (InsertHandPlays).
INSERT INTO work_watched (user_id, work_id, watched_at_ms, marked_at_ms)
SELECT CAST(sqlc.arg(user_id) AS INTEGER), work.id, CAST(sqlc.arg(marked_at_ms) AS INTEGER),
  CAST(sqlc.arg(marked_at_ms) AS INTEGER)
FROM json_each(CAST(sqlc.arg(work_ids_json) AS TEXT)) AS marked
CROSS JOIN work ON work.id = marked.value AND work.kind IN ('movie', 'episode', 'other')
WHERE true
ON CONFLICT (user_id, work_id) DO UPDATE SET
  watched_at_ms = coalesce(work_watched.watched_at_ms, excluded.watched_at_ms), marked_at_ms = excluded.marked_at_ms
-- Only when it changes something (D303, DL9).
WHERE work_watched.watched_at_ms IS NULL OR work_watched.marked_at_ms IS NOT excluded.marked_at_ms;

-- name: MarkWorksUnwatched :exec
-- A person marks titles unwatched by hand (D370 section 4): as never watched, and the positions
-- watched before it no longer where they resume. The caller retires its plays
-- (RetireWorkPlaysOfWorks).
INSERT INTO work_watched (user_id, work_id, watched_at_ms, marked_at_ms)
SELECT CAST(sqlc.arg(user_id) AS INTEGER), work.id, NULL, CAST(sqlc.arg(marked_at_ms) AS INTEGER)
FROM json_each(CAST(sqlc.arg(work_ids_json) AS TEXT)) AS marked
CROSS JOIN work ON work.id = marked.value AND work.kind IN ('movie', 'episode', 'other')
WHERE true
ON CONFLICT (user_id, work_id) DO UPDATE SET watched_at_ms = NULL, marked_at_ms = excluded.marked_at_ms
-- Only when it changes something (D303, DL9).
WHERE work_watched.watched_at_ms IS NOT NULL OR work_watched.marked_at_ms IS NOT excluded.marked_at_ms;

-- name: RestoreWorksWatched :exec
-- An undo puts titles' marks back as they were before a mark by hand (D370 section 4): each named
-- [title id, watched_at_ms, marked_at_ms], one of the two times at least. Its plays are the caller's.
INSERT INTO work_watched (user_id, work_id, watched_at_ms, marked_at_ms)
SELECT CAST(sqlc.arg(user_id) AS INTEGER), work.id, json_extract(restored.value, '$[1]'),
  json_extract(restored.value, '$[2]')
FROM json_each(CAST(sqlc.arg(states_json) AS TEXT)) AS restored
CROSS JOIN work ON work.id = json_extract(restored.value, '$[0]') AND work.kind IN ('movie', 'episode', 'other')
WHERE json_extract(restored.value, '$[1]') IS NOT NULL OR json_extract(restored.value, '$[2]') IS NOT NULL
ON CONFLICT (user_id, work_id) DO UPDATE SET watched_at_ms = excluded.watched_at_ms, marked_at_ms = excluded.marked_at_ms
-- Only when it changes something (D303, DL9).
WHERE (work_watched.watched_at_ms, work_watched.marked_at_ms) IS NOT (excluded.watched_at_ms, excluded.marked_at_ms);

-- name: KeepWatchedFromTrakt :exec
-- What a person's own Trakt holds marks the titles it matched watched (D622 sections 1 and 5): each
-- watch a title and a play at Trakt matched by the trakt package's one matcher (MatchTraktTitles,
-- rule 4), as [title, play, when], those the caller counts (playback.KeepWatchedFromTrakt). A title
-- not watched becomes watched from its first such play; its plays are the caller's.
INSERT INTO work_watched (user_id, work_id, watched_at_ms)
SELECT CAST(sqlc.arg(user_id) AS INTEGER), work.id, min(json_extract(matched.value, '$[2]'))
FROM json_each(CAST(sqlc.arg(watches_json) AS TEXT)) AS matched
CROSS JOIN work ON work.id = json_extract(matched.value, '$[0]') AND work.kind IN ('movie', 'episode')
WHERE true
GROUP BY work.id
ON CONFLICT (user_id, work_id) DO UPDATE SET watched_at_ms = excluded.watched_at_ms
-- Only when it changes something (D303, DL9).
WHERE work_watched.watched_at_ms IS NULL;

-- name: DeleteWorksWatched :exec
-- An undo forgets the marks of titles that had none before a mark by hand.
DELETE FROM work_watched
WHERE user_id = sqlc.arg(user_id)
  AND work_id IN (SELECT value FROM json_each(CAST(sqlc.arg(work_ids_json) AS TEXT)));

-- name: ListWorksWatched :many
-- A person's marks of some titles, those that have one: when each became watched, NULL while it is
-- not, and when they last marked it by hand. The titles drive, by CROSS JOIN.
SELECT work_watched.work_id, work_watched.watched_at_ms, work_watched.marked_at_ms
FROM json_each(CAST(sqlc.arg(work_ids_json) AS TEXT)) AS listed
CROSS JOIN work_watched ON work_watched.user_id = sqlc.arg(user_id) AND work_watched.work_id = listed.value
ORDER BY work_watched.work_id;

-- name: ListWorkFilePlayPositions :many
-- A person's positions in a title's files, each with its file's length where its probe knows it and
-- the latest of their marks by hand of the titles the file is filed as, 0 for none, and whether they
-- watched any of those titles, as GetPlayPosition has them: where each file resumes, which the title's page names its Play by (D477
-- section 3). The title's versions drive, by its index.
SELECT play_position.file_id, play_position.position_ms, play_position.position_read_at_ms,
  CAST(coalesce((SELECT file_probe.duration_ms FROM file_probe WHERE file_probe.file_id = play_position.file_id), 0)
    AS INTEGER) AS duration_ms,
  CAST(coalesce((
    SELECT max(work_watched.marked_at_ms) FROM file_filing AS filed
    CROSS JOIN version AS filed_version ON filed_version.id = filed.version_id
    CROSS JOIN work_watched ON work_watched.user_id = play_position.user_id
      AND work_watched.work_id = filed_version.work_id
    WHERE filed.file_id = play_position.file_id), 0) AS INTEGER) AS marked_at_ms,
  CAST(EXISTS (
    SELECT 1 FROM file_filing AS filed
    CROSS JOIN version AS filed_version ON filed_version.id = filed.version_id
    CROSS JOIN work_watched ON work_watched.user_id = play_position.user_id
      AND work_watched.work_id = filed_version.work_id AND work_watched.watched_at_ms IS NOT NULL
    WHERE filed.file_id = play_position.file_id) AS INTEGER) AS is_title_watched
FROM version
CROSS JOIN file_filing ON file_filing.version_id = version.id
CROSS JOIN play_position ON play_position.user_id = sqlc.arg(user_id) AND play_position.file_id = file_filing.file_id
WHERE version.work_id = sqlc.arg(work_id) AND version.removed_at_ms IS NULL;

-- name: ForgetWatchedWithoutPlays :exec
-- A title whose last live play went is no longer watched (D622 section 6): its mark keeps when it
-- was marked by hand, so an older play at Trakt is still not counted after it; one never marked
-- goes (ForgetUnmarkedWithoutPlays), as a row must hold a watch or a mark.
UPDATE work_watched
SET watched_at_ms = NULL
WHERE work_watched.user_id = sqlc.arg(user_id) AND work_watched.work_id = sqlc.arg(work_id)
  AND work_watched.watched_at_ms IS NOT NULL AND work_watched.marked_at_ms IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM live_work_play AS held WHERE held.user_id = sqlc.arg(user_id) AND held.work_id = sqlc.arg(work_id));

-- name: ForgetUnmarkedWithoutPlays :exec
-- A title never marked by hand whose last live play went is no longer watched (D622 section 6).
DELETE FROM work_watched
WHERE work_watched.user_id = sqlc.arg(user_id) AND work_watched.work_id = sqlc.arg(work_id)
  AND work_watched.marked_at_ms IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM live_work_play AS held WHERE held.user_id = sqlc.arg(user_id) AND held.work_id = sqlc.arg(work_id));

-- name: ListFilesByUse :many
-- Every live video file a library covers whose probe is kept, with when anyone last played it (the
-- latest moment of any person's position in it, 0 for never) and when it was first found: owed work
-- is made in that order, the files played most lately first, then the newest found (D649 section 4).
-- Which are part-way through is the library's rule (ResumeThresholds), applied to ListPartwayPositions.
SELECT f.id,
  CAST(coalesce((SELECT max(played.position_read_at_ms) FROM play_position AS played WHERE played.file_id = f.id), 0)
    AS INTEGER) AS latest_played_at_ms,
  CAST(coalesce((SELECT min(found.first_seen_at_ms) FROM place AS found WHERE found.file_id = f.id), 0)
    AS INTEGER) AS found_at_ms
FROM file f
CROSS JOIN file_place ON file_place.file_id = f.id
CROSS JOIN place AS own ON own.id = file_place.place_id
WHERE own.removed_at_ms IS NULL AND own.read_outcome = 'read' AND f.sidecar_kind IS NULL
  AND EXISTS (SELECT 1 FROM file_probe WHERE file_probe.file_id = f.id)
  AND EXISTS (SELECT 1 FROM library_place WHERE library_place.place_id = own.id)
ORDER BY latest_played_at_ms DESC, found_at_ms DESC, f.id;

-- name: ListPartwayPositions :many
-- Every person's position past a file's start, with the file's length where its probe knows it, the
-- latest of the person's marks by hand of the titles the file is filed as (0 for none) and whether
-- they watched any of those titles, as ListWorkFilePlayPositions has them: which files are part-way
-- through, whose owed work is made first (D649 section 4).
SELECT play_position.file_id, play_position.position_ms, play_position.position_read_at_ms,
  CAST(coalesce((SELECT file_probe.duration_ms FROM file_probe WHERE file_probe.file_id = play_position.file_id), 0)
    AS INTEGER) AS duration_ms,
  CAST(coalesce((
    SELECT max(work_watched.marked_at_ms) FROM file_filing AS filed
    CROSS JOIN version AS filed_version ON filed_version.id = filed.version_id
    CROSS JOIN work_watched ON work_watched.user_id = play_position.user_id
      AND work_watched.work_id = filed_version.work_id
    WHERE filed.file_id = play_position.file_id), 0) AS INTEGER) AS marked_at_ms,
  CAST(EXISTS (
    SELECT 1 FROM file_filing AS filed
    CROSS JOIN version AS filed_version ON filed_version.id = filed.version_id
    CROSS JOIN work_watched ON work_watched.user_id = play_position.user_id
      AND work_watched.work_id = filed_version.work_id AND work_watched.watched_at_ms IS NOT NULL
    WHERE filed.file_id = play_position.file_id) AS INTEGER) AS is_title_watched
FROM play_position
WHERE play_position.position_ms > 0;

-- name: ListWatchedToCarry :many
-- What each person watched of a file whose item of one kind no library of that kind owns any more,
-- carried to its item of the kind libraryID files it as, where the person has no mark of their own:
-- a folder moved to a library of another kind files its videos anew, and what was watched comes with
-- them on a best effort (D671 section 7). A copy still owned by a library of the old kind carries
-- nothing (D671 section 4). Driven by the watched marks, a person's few hundred, each a look at its
-- title's files.
SELECT old_watched.user_id, new_version.work_id, CAST(max(old_watched.watched_at_ms) AS INTEGER) AS watched_at_ms
FROM work_watched AS old_watched
CROSS JOIN version AS old_version ON old_version.work_id = old_watched.work_id
CROSS JOIN file_filing AS old_filing ON old_filing.version_id = old_version.id
CROSS JOIN file_filing AS new_filing ON new_filing.file_id = old_filing.file_id
  AND new_filing.library_kind <> old_filing.library_kind AND new_filing.version_id IS NOT NULL
CROSS JOIN version AS new_version ON new_version.id = new_filing.version_id AND new_version.removed_at_ms IS NULL
CROSS JOIN work AS new_work ON new_work.id = new_version.work_id AND new_work.kind IN ('movie', 'episode', 'other')
WHERE old_watched.watched_at_ms IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM version_library AS here
    WHERE here.library_id = sqlc.arg(library_id) AND here.version_id = new_filing.version_id
      AND here.file_id = new_filing.file_id)
  AND NOT EXISTS (
    SELECT 1 FROM version_library AS kept
    WHERE kept.version_id = old_filing.version_id AND kept.file_id = old_filing.file_id)
  AND NOT EXISTS (
    SELECT 1 FROM work_watched AS already
    WHERE already.user_id = old_watched.user_id AND already.work_id = new_version.work_id)
GROUP BY old_watched.user_id, new_version.work_id
ORDER BY old_watched.user_id, new_version.work_id;
