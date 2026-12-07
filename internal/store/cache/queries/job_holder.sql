-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Who holds an assigned job's work (schema.md, cache.db; D234 section 7): written by the queue alone,
-- as it records the job assigned (internal/store's JobStorage.Record), deleted by job_au once the job
-- is no longer assigned, and read by the core's exchanges with nodes as it starts.

-- name: InsertJobHolder :exec
INSERT INTO job_holder (job_id, attempt_token, node_id, node_start_id, work_json, sent_at)
VALUES (?, ?, ?, ?, ?, ?);

-- name: ListJobHolders :many
SELECT job_holder.job_id, job_holder.attempt_token, job.kind AS job_kind, job.priority AS job_priority,
       job_holder.node_id, job_holder.node_start_id, job_holder.work_json, job_holder.sent_at
FROM job_holder JOIN job ON job.id = job_holder.job_id
ORDER BY job_holder.sent_at, job_holder.job_id;
