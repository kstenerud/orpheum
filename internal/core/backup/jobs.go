// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/localtime"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// Queue is where backups are asked for: jobs.Queue.
type Queue interface {
	Enqueue(ctx context.Context, request jobs.Request) (bool, error)
}

// Settings are the backup settings the service reads when it needs them.
type Settings interface {
	Int(ctx context.Context, key settings.Key) (int64, error)
	Duration(ctx context.Context, key settings.Key) (time.Duration, error)
	Zone(ctx context.Context) (localtime.Zone, error)
}

// Zone is the server's time zone, which a backup's name says its time in (web-restore.md §5): its
// settings', or UTC before UseQueue gives it any, or when they cannot be read, said in the log, as a
// backup is still made and named.
func (service *Service) Zone(ctx context.Context) localtime.Zone {
	if service.settings == nil {
		return localtime.UTC()
	}
	zone, err := service.settings.Zone(ctx)
	if err != nil {
		if service.logger != nil {
			service.logger.WarnContext(ctx, "the server's time zone could not be read; a backup's name is in UTC",
				slogx.EventKey, "backupZoneUnread", "err", err)
		}
		return localtime.UTC()
	}
	return zone
}

// Newest is the newest backup the server made in its backups directory, as NewestOf says, its name
// read in the server's zone; false when it made none.
func (service *Service) Newest(ctx context.Context) (Newest, bool, error) {
	files, err := service.List()
	if err != nil {
		return Newest{}, false, err
	}
	newest, isAny := NewestOf(files, service.Zone(ctx))
	return newest, isAny, nil
}

// JobArgs are a backup job's arguments: whether it holds secret.key, which a person asks for and
// a scheduled backup never does, and whether the schedule asked for it (D243 §11).
type JobArgs struct {
	IncludesKey bool `json:"includesKey,omitempty"`
	IsScheduled bool `json:"isScheduled,omitempty"`
}

// JobArgsMerge is how a repeat request for a backup folds into the one queued: it holds the key
// when either asked for it, which only a person does, and is scheduled only when both were. A
// backup running covers a request unless the request asks for the key and the running one does not
// hold it.
func JobArgsMerge() jobs.ArgsMerge {
	return jobs.ArgsMerge{
		Merge: func(queued, requested string) (string, error) {
			queuedArgs, requestedArgs, err := readArgsPair(queued, requested)
			if err != nil {
				return "", err
			}
			return argsJSON(JobArgs{
				IncludesKey: queuedArgs.IncludesKey || requestedArgs.IncludesKey,
				IsScheduled: queuedArgs.IsScheduled && requestedArgs.IsScheduled,
			}), nil
		},
		Covers: func(running, requested string) (bool, error) {
			runningArgs, requestedArgs, err := readArgsPair(running, requested)
			return runningArgs.IncludesKey || !requestedArgs.IncludesKey, err
		},
	}
}

// readArgsPair reads two backup jobs' arguments.
func readArgsPair(first, second string) (firstArgs, secondArgs JobArgs, err error) {
	if err = strictjson.Unmarshal([]byte(first), &firstArgs); err != nil {
		return firstArgs, secondArgs, fmt.Errorf("read a backup job's arguments: %w", err)
	}
	if err = strictjson.Unmarshal([]byte(second), &secondArgs); err != nil {
		return firstArgs, secondArgs, fmt.Errorf("read a backup request's arguments: %w", err)
	}
	return firstArgs, secondArgs, nil
}

// UseQueue makes the service ask for backups as jobs on queue, reading its schedule from config.
// Set before the server answers requests.
func (service *Service) UseQueue(queue Queue, config Settings) {
	service.queue, service.settings = queue, config
}

// Request asks for a backup now, as a job the job view shows (D243 §11): a person's, at their
// priority, holding secret.key when includesKey says so. One that would hold a key the instance
// does not have is ErrNoKeyToInclude at once.
func (service *Service) Request(ctx context.Context, includesKey bool) error {
	if includesKey {
		if _, err := service.directories.ReadPersistentFile(secrets.KeyFileName); errors.Is(err,
			instancedir.ErrNotFound) {
			return ErrNoKeyToInclude
		} else if err != nil {
			return err
		}
	}
	return service.enqueue(ctx, JobArgs{IncludesKey: includesKey}, jobs.PriorityPersonsRequest,
		"an admin asked for a backup now")
}

// QueueScheduled asks for the scheduled backup when it is due, and says how many it asked for: one
// when the newest backup is backupEveryHours old and the database has changed since the last
// backup this server made, or there is none; none otherwise (D305 §2). A sweep calls it.
func (service *Service) QueueScheduled(ctx context.Context) (int, error) {
	every, err := service.settings.Duration(ctx, settings.BackupEveryHours)
	if err != nil {
		return 0, fmt.Errorf("read backupEveryHours: %w", err)
	}
	files, err := service.directories.ListBackups()
	if err != nil {
		return 0, err
	}
	newest, isAny := NewestOf(files, service.Zone(ctx))
	if isAny && (service.clock.Now().Sub(newest.MadeAt) < every || service.isUnchangedSinceLastBackup()) {
		return 0, nil
	}
	if enqueueErr := service.enqueue(ctx, JobArgs{IsScheduled: true}, jobs.PriorityBackground,
		"the scheduled backup is due"); enqueueErr != nil {
		return 0, enqueueErr
	}
	return 1, nil
}

// isUnchangedSinceLastBackup is whether nothing was committed since the last backup this server
// made; false when it has made none since it started, which a backup made then answers.
func (service *Service) isUnchangedSinceLastBackup() bool {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	return service.hasBackedUp && service.commits != nil && service.commits() == service.commitsAtBackup
}

// HandleBackup makes the backup a job asked for, then thins the backups (prune).
func (service *Service) HandleBackup(ctx context.Context, job jobs.Job) error {
	var args JobArgs
	if err := strictjson.Unmarshal([]byte(job.ArgsJSON), &args); err != nil {
		return jobs.MarkPermanent(fmt.Errorf("read backup job %d's arguments: %w", job.ID, err))
	}
	kind := KindByAdmin
	if args.IsScheduled {
		kind = KindHourly
	}
	if _, err := service.makeOf(ctx, kind, args.IncludesKey); err != nil {
		if errors.Is(err, ErrNoKeyToInclude) {
			return jobs.MarkPermanent(err)
		}
		return err
	}
	return service.prune(ctx)
}

// thinning is how many backups prune keeps: the newest hourly, then the newest of each of the
// daily days and the weekly weeks before (D305 §2).
type thinning struct {
	hourly, daily, weekly int64
}

// prune thins the backups to backupsKeptHourly of the newest, then the newest of each of the
// backupsKeptDaily days and the backupsKeptWeekly weeks, in UTC, its names' time; the copies kept
// before a restore or a migration are not backups the server made, and are never pruned (D305 §2).
func (service *Service) prune(ctx context.Context) error {
	var keeps thinning
	for _, read := range []struct {
		key  settings.Key
		into *int64
	}{
		{settings.BackupsKeptHourly, &keeps.hourly},
		{settings.BackupsKeptDaily, &keeps.daily},
		{settings.BackupsKeptWeekly, &keeps.weekly},
	} {
		value, err := service.settings.Int(ctx, read.key)
		if err != nil {
			return fmt.Errorf("read %s: %w", read.key, err)
		}
		*read.into = value
	}
	files, err := service.directories.ListBackups()
	if err != nil {
		return err
	}
	for _, name := range backupsPastThinning(backupNames(files), keeps, service.Zone(ctx)) {
		if removeErr := service.directories.RemoveBackupFile(name); removeErr != nil {
			return removeErr
		}
		// Only the copy of a backup this server pruned goes: the folder's other files are the user's,
		// and a copy of an earlier install's, which a restore after a fresh one needs, stays.
		if service.copies != nil {
			if removeErr := service.copies.Remove(name); removeErr != nil {
				service.sayCopy(ctx, removeErr)
			}
		}
	}
	return nil
}

// CatchUpCopies asks, at the server's start, for a backup when the backup copies folder holds no copy
// of the newest backup, so the first start after an update already has a copy, and the keys' file
// beside it once an admin chose its password (D861 §4): a copy is written from a backup's snapshot as
// it is made, never from the backup kept. With no backup yet the scheduled one is due at once; a folder
// it cannot list is logged, and nothing is asked for. First it removes the hidden temporary a copy or
// the keys' file cut short by a crash left, which no later copy removes.
func (service *Service) CatchUpCopies(ctx context.Context) error {
	if service.copies == nil {
		return nil
	}
	if err := service.copies.RemoveTemporaries(func(name string) bool {
		return name == KeysFileName || isMadeByTheServer(name)
	}); err != nil {
		service.sayCopy(ctx, err)
	}
	files, err := service.directories.ListBackups()
	if err != nil {
		return err
	}
	backups := backupNames(files)
	if len(backups) == 0 {
		return nil
	}
	copied, err := service.copies.List()
	if err != nil {
		service.sayCopy(ctx, err)
		return nil
	}
	if slices.Contains(copied, newestFirst(backups, service.Zone(ctx))[0]) {
		return nil
	}
	return service.enqueue(ctx, JobArgs{IsScheduled: true}, jobs.PriorityBackground,
		"the backup copies folder has no copy of the newest backup")
}

// backupsPastThinning are the backups, of names, that keeps does not keep: past the newest hourly,
// all but the newest of each day back to the daily'th day with one, and of each week to the weekly'th.
// Names are read in zone, the server's.
func backupsPastThinning(names []string, keeps thinning, zone localtime.Zone) []string {
	sorted := newestFirst(names, zone)
	kept := map[string]bool{}
	for index, name := range sorted {
		if int64(index) < keeps.hourly {
			kept[name] = true
		}
	}
	keepNewestOf := func(periodOf func(time.Time) string, count int64) {
		periods := map[string]bool{}
		for _, name := range sorted {
			madeAt, _, isMade := madeAtOf(name, zone)
			if !isMade {
				continue
			}
			period := periodOf(madeAt)
			if periods[period] {
				continue
			}
			if int64(len(periods)) >= count {
				return
			}
			periods[period] = true
			kept[name] = true
		}
	}
	keepNewestOf(func(madeAt time.Time) string { return madeAt.UTC().Format(time.DateOnly) }, keeps.daily)
	keepNewestOf(func(madeAt time.Time) string {
		year, week := madeAt.UTC().ISOWeek()
		return fmt.Sprintf("%d-W%02d", year, week)
	}, keeps.weekly)
	return slices.DeleteFunc(sorted, func(name string) bool { return kept[name] })
}

// enqueue asks for a backup job.
func (service *Service) enqueue(ctx context.Context, args JobArgs, priority int64, reason string) error {
	if service.queue == nil {
		return errors.New("backups are not jobs yet: the server's queue is not set")
	}
	if _, err := service.queue.Enqueue(ctx, jobs.Request{
		Kind: jobs.KindBackup, ArgsJSON: argsJSON(args), Priority: priority, Reason: reason,
	}); err != nil {
		return fmt.Errorf("queue a backup: %w", err)
	}
	return nil
}

// backupNames are the names of the backups the server made of its running, among the backup
// directory's files, by an old name or a new one (isMadeByTheServer).
func backupNames(files []instancedir.BackupFile) []string {
	var names []string
	for _, file := range files {
		if isMadeByTheServer(file.Name) {
			names = append(names, file.Name)
		}
	}
	return names
}

// madeByTheServer are the names, of names, of backups the server made, by its naming pattern with a
// time it can read: in a restore's chosen folder and the backup copies folder, where a file of any
// other name is not the server's (the copies folder is the user's).
func madeByTheServer(names []string) []string {
	var made []string
	for _, name := range names {
		if isMadeByTheServer(name) {
			made = append(made, name)
		}
	}
	return made
}

// Newest is the newest backup the server made, as its name says: never a copy kept before a restore
// or a migration, which is not a backup of the server's running.
type Newest struct {
	Name   string
	MadeAt time.Time
}

// NewestOf is the newest backup the server made among files, their names read in zone, the server's;
// false when it made none.
func NewestOf(files []instancedir.BackupFile, zone localtime.Zone) (Newest, bool) {
	var newest Newest
	for _, name := range backupNames(files) {
		if madeAt, _, isMade := madeAtOf(name, zone); isMade && madeAt.After(newest.MadeAt) {
			newest = Newest{Name: name, MadeAt: madeAt}
		}
	}
	return newest, !newest.MadeAt.IsZero()
}

// IsOld says whether the backup is older at now than warnAfter, backupAgeWarningHours: the one
// judgement orpheum doctor and the server's backupOld problem both make (D835 §3).
func (newest Newest) IsOld(now time.Time, warnAfter time.Duration) bool {
	return now.Sub(newest.MadeAt) > warnAfter
}

// argsJSON is a backup job's arguments as the queue keeps them.
func argsJSON(args JobArgs) string {
	encoded, err := json.Marshal(args)
	if err != nil {
		return "{}" // two booleans always encode
	}
	return string(encoded)
}
