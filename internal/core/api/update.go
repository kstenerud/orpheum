// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/discovery/release"
	"github.com/kstenerud/orpheum/internal/core/discovery"
)

// Releases says what the server knows of releases newer than its own: discovery.Service, which
// asks its discovery's release record (security-updates.md Part A).
type Releases interface {
	Release() discovery.Release
	// CheckReleaseNow reads the release record at once, at most once a minute, refusing with
	// discovery.ErrCheckedJustNow sooner (D462 §8), and is what the server knows after.
	CheckReleaseNow(ctx context.Context) (discovery.Release, error)
}

// SecurityFixBody is a security fix the server's version lacks.
type SecurityFixBody struct {
	Summary string `doc:"What the fix fixes, in a sentence for the admin" json:"summary"`
	FixedIn string `doc:"The first release that has it, \"v0.3.2\"" json:"fixedIn"`
}

// HeldBackBody is the newest release, held back because the discovery the server is enrolled with
// does not speak what it needs: the discovery is updated first, and then this server (D586 §4).
type HeldBackBody struct {
	Version string   `doc:"The newest release, newer than this server's, which waits until the discovery is updated" json:"version"` //nolint:lll // one struct tag
	Needs   []string `doc:"What it needs of the discovery, each <boundary>=<major>, discovery-core=2" json:"needs" nullable:"false"` //nolint:lll // one struct tag
	Issuer  string   `doc:"The discovery that must be updated first, the address its admin enrolled the server by" json:"issuer"`    //nolint:lll // one struct tag
	Name    string   `doc:"What the discovery's address document calls it; empty when it names none" json:"name,omitempty"`          //nolint:lll // one struct tag
	Release string   `doc:"The release the discovery runs, as it said; empty when it did not say" json:"release,omitempty"`          //nolint:lll // one struct tag
	// IsSuggested is whether the discovery is the suggested service, which the project runs and
	// updates itself, so that the wait ends with nothing for the admin to do.
	IsSuggested bool `doc:"Whether the discovery is the one this build suggests, the known Orpheum service, which the project updates" json:"isSuggested"` //nolint:lll // one struct tag
}

// WithdrawnBody is the publisher's withdrawal of the server's own release, and what the publisher
// advises its admins to do (D852).
type WithdrawnBody struct {
	WithdrawnAtMs int64  `doc:"Unix milliseconds the publisher withdrew this server's release" json:"withdrawnAtMs"`
	Why           string `doc:"Why, in a line for the admin" json:"why"`
	Advice        string `doc:"What the publisher advises: wait for a fix, update to the latest, go back to an older release, stop the server until a fix, or own, its words alone" enum:"wait,update,back,stop,own" json:"advice"` //nolint:lll // one struct tag
	Words         string `doc:"The publisher's own advice, one line, after the canned one or alone" json:"words,omitempty"`                                                                                                         //nolint:lll // one struct tag
	// Back is the release to go back to, with the advice back alone; BackCommand installs it as
	// Command installs an update.
	Back        string `doc:"With back, the older release to go back to" json:"back,omitempty"`
	BackCommand string `doc:"With back, what installs it, run as the update's command is; empty when the record does not say where to pull it" json:"backCommand,omitempty"`           //nolint:lll // one struct tag
	BackSchema  int    `doc:"With back, the database schema it runs, which names the copy kept before migrating, pre-migrate-v<n>.sqlite; 0 when unknown" json:"backSchema,omitempty"` //nolint:lll // one struct tag
	// IsRestoreNeeded is whether going back needs the database restored from the copy kept before
	// migrating: the release cannot use it as it stands, or whether it can is unknown.
	IsRestoreNeeded bool `doc:"With back, whether the database must first be restored from the copy kept before migrating, as the older release cannot use it as it stands; true when unknown" json:"isRestoreNeeded,omitempty"` //nolint:lll // one struct tag
}

// UpdateBody is what the server knows of an update for its admins (security-updates.md Part B): a
// security fix its version lacks, shown on every page, or a newer release, shown on its settings.
type UpdateBody struct {
	Version string `doc:"This server's version: a release's tag, or dev for a build of none, which knows of no update" json:"version"`                     //nolint:lll // one struct tag
	Latest  string `doc:"The newest release, when it is newer than this server's; empty when it runs the latest or knows of none" json:"latest,omitempty"` //nolint:lll // one struct tag
	Digest  string `doc:"The newest release's image digest, sha256:..., for the admin to check" json:"digest,omitempty"`
	// Security is the security fix this version lacks; absent when none is pending.
	Security *SecurityFixBody `json:"security,omitempty"`
	// HeldBack is the newest release while the discovery cannot serve it: Latest and Command are then
	// empty, so that nothing is offered to install (D586 §4); absent when nothing waits.
	HeldBack *HeldBackBody `json:"heldBack,omitempty"`
	// Withdrawn is the publisher's withdrawal of this server's release; absent while it stands.
	Withdrawn   *WithdrawnBody `json:"withdrawn,omitempty"`
	Command     string         `doc:"What installs the update, run on the server's machine as the user who installed it (D314); empty with no update" json:"command,omitempty"`                  //nolint:lll // one struct tag
	CheckedAtMs int64          `doc:"Unix milliseconds a signed release record was last read; 0 before one has" json:"checkedAtMs"`                                                              //nolint:lll // one struct tag
	StaleAtMs   int64          `doc:"Unix milliseconds the release record held expired, since when the server cannot confirm it knows of every fix; 0 while current" json:"staleAtMs,omitempty"` //nolint:lll // one struct tag
	Problem     string         `doc:"What the last reading of the release record found wrong, for the admin" json:"problem,omitempty"`                                                           //nolint:lll // one struct tag
	// InstallRoute is how the server was installed, so the page shows only that way's steps to update
	// (D450 §2).
	InstallRoute string `doc:"How the server was installed: script (the install script) or the route of the compose file it runs; absent when unknown, when every route's steps apply" enum:"script,omv,synology,portainer,casaos,docker,mac,windows" json:"installRoute,omitempty"` //nolint:lll // one struct tag
	// ComposeFile is a newer compose file than the one that started the server, which the household
	// takes by pasting it (D461 §3); absent when it runs the newest or no compose file started it.
	ComposeFile *ComposeFileBody `json:"composeFile,omitempty"`
	// InstallDirectory is the folder the install script installed the server in, which Command names
	// with --dir; absent when the server does not know it, when the page says how to name it.
	InstallDirectory string `doc:"The folder on the server's machine the install script installed it in, which the command names; absent when unknown" json:"installDirectory,omitempty"` //nolint:lll // one struct tag
	// PinnedTag is the version the compose file pins in place of latest, so the NAS's own update
	// button pulls the same one until the household changes it (D462 §10.7); absent with latest.
	PinnedTag string `doc:"The image tag the compose file pins in place of latest, which its update button keeps pulling until it is changed; absent with latest" json:"pinnedTag,omitempty"` //nolint:lll // one struct tag
}

// ComposeFile is the version of the compose file that started the server, 0 when none did, and what
// this build knows of the newest: its version and what each version after the first brings (D461 §3).
type ComposeFile struct {
	Running int
	Newest  int
	Changes map[int]string
	// Filled is the newest file for the server's route, with what the server knows of the household's
	// own values filled in (D462 §4); empty when it has none.
	Filled string
}

// ComposeFileBody is a newer compose file than the one that started the server, and what it brings.
type ComposeFileBody struct {
	Version int      `doc:"The version of the compose file that started the server" json:"version"`
	Newest  int      `doc:"The newest compose file's version" json:"newest"`
	Brings  []string `doc:"What each version after the server's brings, oldest first, a sentence each for the admin" json:"brings" nullable:"false"`                                           //nolint:lll // one struct tag
	File    string   `doc:"The newest compose file for the way the server was installed, the household's values filled in, to paste over its own; empty when the server has none" json:"file"` //nolint:lll // one struct tag
}

// newerComposeFile is the newer compose file there is than the one that started the server; nil when
// none started it or it is the newest.
func newerComposeFile(file ComposeFile) *ComposeFileBody {
	if file.Running < 1 || file.Running >= file.Newest {
		return nil
	}
	body := &ComposeFileBody{Version: file.Running, Newest: file.Newest, Brings: []string{}, File: file.Filled}
	for version := file.Running + 1; version <= file.Newest; version++ {
		if brings := file.Changes[version]; brings != "" {
			body.Brings = append(body.Brings, brings)
		}
	}
	return body
}

// UpdateOutput is GET /system/update's answer.
type UpdateOutput struct {
	Body UpdateBody
}

func (server *Server) registerUpdate() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getSystemUpdate", Method: http.MethodGet, Path: "/system/update",
		Tags:       []string{tagRunningIt},
		Summary:    "What the server knows of an update: a security fix its version lacks, or a newer release",
		Extensions: callableBy(capabilityAdmin),
	}, server.getSystemUpdate)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "checkSystemUpdate", Method: http.MethodPost, Path: "/system/update/check",
		Tags: []string{tagRunningIt},
		Summary: "Read the release record at once, at most once a minute, and say what the server knows " +
			"after (D462 §8)",
		Extensions: callableBy(capabilityAdmin),
	}, server.checkSystemUpdate)
}

func (server *Server) getSystemUpdate(ctx context.Context, input *AuthorizationHeader) (*UpdateOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	return knownUpdateOutput(dependencies), nil
}

// knownUpdateOutput is what the server knows of an update now, as GET /system/update and an admin's
// shell read of /me say it (D476).
func knownUpdateOutput(dependencies *Dependencies) *UpdateOutput {
	known := discovery.Release{Version: dependencies.Installation.Version}
	if dependencies.Releases != nil {
		known = dependencies.Releases.Release()
	}
	return updateOutput(dependencies, known)
}

// errNoReleaseCheck is Check now's refusal on a server that reads no release record.
var errNoReleaseCheck = newError(http.StatusConflict, CodeConflict, "this server reads no release record")

func (server *Server) checkSystemUpdate(ctx context.Context, input *AuthorizationHeader) (*UpdateOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if dependencies.Releases == nil {
		return nil, errNoReleaseCheck
	}
	known, err := dependencies.Releases.CheckReleaseNow(ctx)
	if errors.Is(err, discovery.ErrCheckedJustNow) {
		return nil, newError(http.StatusTooManyRequests, CodeRateLimited, err.Error())
	}
	if err != nil {
		return nil, server.logInternalError(ctx, "check for an update", err)
	}
	return updateOutput(dependencies, known), nil
}

// updateOutput is what the server knows of an update, known among it, as GET /system/update says it.
func updateOutput(dependencies *Dependencies, known discovery.Release) *UpdateOutput {
	body := UpdateBody{Version: known.Version}
	if dependencies.Releases != nil {
		body = updateBody(known, dependencies.Installation.PublishedImage)
	}
	if known.HeldBack != nil {
		var status discovery.Status
		if dependencies.Discovery != nil {
			status = dependencies.Discovery.Status()
		}
		body.HeldBack = heldBackBody(*known.HeldBack, status)
	}
	body.InstallRoute = dependencies.Installation.Route
	if known.Withdrawn != nil {
		body.Withdrawn = withdrawnBody(*known.Withdrawn, dependencies.Installation.IsDatabaseUsableBy)
	}
	// The script's folder written out, so the command is right as copied (the owner, 2026-11-17):
	// without it the script installs over ~/orpheum, which a server elsewhere is not.
	if directory := dependencies.Installation.Directory; directory != "" {
		body.Command = inDirectory(body.Command, directory)
		isBack := body.Withdrawn != nil && body.Withdrawn.BackCommand != ""
		if isBack {
			body.Withdrawn.BackCommand = inDirectory(body.Withdrawn.BackCommand, directory)
		}
		if body.Command != "" || isBack {
			body.InstallDirectory = directory
		}
	}
	body.ComposeFile = newerComposeFile(dependencies.Installation.ComposeFile)
	if tag := dependencies.Installation.ImageTag; tag != "" && tag != latestTag {
		body.PinnedTag = tag
	}
	return &UpdateOutput{Body: body}
}

// inDirectory is command, an install script's, installing in directory; empty for none.
func inDirectory(command, directory string) string {
	if command == "" {
		return ""
	}
	return command + " -s -- --dir " + shellWord(directory)
}

// withdrawnBody is the withdrawal as the API sends it: going back, its command from where the signed
// record says the release may be pulled, by its digest, and a restore needed unless isUsableBy says
// the database is usable by the release's schema.
func withdrawnBody(withdrawn release.Withdrawn, isUsableBy func(schema int) bool) *WithdrawnBody {
	advice := withdrawn.Advice
	body := &WithdrawnBody{
		WithdrawnAtMs: withdrawn.At.UnixMilli(), Why: withdrawn.Why, Advice: string(advice.Kind), Words: advice.Words,
	}
	if advice.Kind != release.AdviceBack {
		return body
	}
	body.Back, body.BackSchema = advice.Back, withdrawn.BackSchema
	if withdrawn.Location != "" && withdrawn.BackDigest != "" {
		body.BackCommand = "docker run --rm " + withdrawn.Location + "@" + withdrawn.BackDigest + " install-script | sh"
	}
	body.IsRestoreNeeded = withdrawn.BackSchema == 0 || isUsableBy == nil || !isUsableBy(withdrawn.BackSchema)
	return body
}

// heldBackBody is the release held back, as the API sends it, with the discovery that status names.
func heldBackBody(held discovery.HeldBack, status discovery.Status) *HeldBackBody {
	return &HeldBackBody{
		Version: held.Version, Needs: append([]string{}, held.Needs.Pairs()...), Issuer: status.Issuer,
		Name: status.Name, Release: status.DiscoveryRelease, IsSuggested: status.IsSuggested,
	}
}

// latestTag is the image tag a compose file runs unless it pins a version.
const latestTag = "latest"

// updateBody is known as the API sends it, its command the install script of the release to go to
// from image, the repository each version is published in: the latest, which has every fix. While a
// release is held back nothing is installed: every route follows the latest (D586 §4).
func updateBody(known discovery.Release, image string) UpdateBody {
	body := UpdateBody{Version: known.Version, Latest: known.Latest, Digest: known.Digest, Problem: known.Problem}
	if !known.CheckedAt.IsZero() {
		body.CheckedAtMs = known.CheckedAt.UnixMilli()
	}
	if !known.StaleSince.IsZero() {
		body.StaleAtMs = known.StaleSince.UnixMilli()
	}
	target := known.Latest
	if known.Security != nil {
		body.Security = &SecurityFixBody{Summary: known.Security.Summary, FixedIn: known.Security.FixedIn}
		if target == "" {
			target = known.Security.FixedIn
		}
	}
	switch {
	case known.HeldBack != nil:
	case known.Latest != "" && known.Location != "" && known.Digest != "":
		// From where the signed record says the release may be pulled, by its digest, which the
		// record signed: the registry is a mirror (D391 §6).
		body.Command = "docker run --rm " + known.Location + "@" + known.Digest + " install-script | sh"
	case target != "" && image != "":
		// The install script of the release's own image, run again over the household's deployment,
		// updates it and keeps everything (D314; install.sh).
		body.Command = "docker run --rm " + image + ":" + target + " install-script | sh"
	}
	return body
}

// plainShellCharacters are the characters a POSIX shell reads as part of a word wherever they are.
const plainShellCharacters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/._-+:@,="

// shellWord is s as one word of a POSIX shell's command line: as it is when every character is
// plain, else in single quotes, each quote of its own closed, escaped and opened again.
func shellWord(s string) string {
	if s != "" && strings.Trim(s, plainShellCharacters) == "" {
		return s
	}
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}
