// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"time"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/release"
	"github.com/kstenerud/orpheum/discovery/trust"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/store"
)

// Exit statuses: a usage error is told apart from a release refused.
const (
	exitSuccess = 0
	exitFailure = 1
	exitUsage   = 2
)

func main() {
	os.Exit(run(os.Args[1:], clock.System{}.Now(), os.Stdout, os.Stderr))
}

// run writes the release its arguments name into the record they name, at now, says how to sign it,
// and returns the exit status.
func run(arguments []string, now time.Time, stdout, stderr io.Writer) int {
	flags := flag.NewFlagSet("release-record", flag.ContinueOnError)
	flags.SetOutput(stderr)
	path := flags.String("record", "", "the unsigned release record's file, made when absent (required)")
	tag := flags.String("version", "", "the release's tag, v0.3.2 (required)")
	digest := flags.String("digest", "", "the release image's digest, sha256:... (required)")
	security := flags.String("security", "",
		"what the release fixes, in a sentence for an admin: every older release lacking a fix is marked as "+
			"needing this one; omitted, a plain release")
	identity := flags.String("id", "", "the publisher's identity, op1-...: needed for a record made new")
	rootVersion := flags.Int64("root-version", 0, "the publisher chain's version the record is signed under; "+
		"omitted, the record's own")
	built := provenanceFlags(flags)
	withdrawal := withdrawalFlags(flags)
	ofSchema := flags.Bool("schema-of-source", false, "the release runs the database schema of the source this "+
		"program is built from, so that a core on a release withdrawn later knows whether going back to it "+
		"needs the copy kept before migrating (D852 §3): the release workflow, which runs the tag's own "+
		"source, passes it")
	var pulls, locations, needed []string
	flags.Func("needs", "what the release needs of the discovery its core is enrolled with, "+
		"<boundary>=<major>, discovery-core=2: a core is offered it only once its discovery speaks that "+
		"(D586 §4); repeated; omitted, it needs nothing", appendTo(&needed))
	ofSource := flags.Bool("needs-of-source", false, "the release also needs what the source this program is "+
		"built from speaks to its discovery, discovery-core=<its protocol major>: the release workflow, "+
		"which runs the tag's own source, passes it")
	flags.Func("pull", "an image repository the release may be pulled from, registry.example/orpheum; "+
		"repeated; omitted, the record's own", appendTo(&pulls))
	flags.Func("location", "a place the record is served; repeated; omitted, the record's own", appendTo(&locations))
	isParsed := isParsedWithRecord(flags, arguments, path)
	if isParsed && withdrawal.isAsked() {
		return withdrawal.run(*path, now, stdout, stderr)
	}
	if !isParsed || *tag == "" || *digest == "" {
		return write(stderr, "usage: release-record --record <file> --version <tag> --digest <sha256:...> "+
			"[--security <summary>] [--needs <boundary>=<major>]... [--needs-of-source] [--id <op1-...>] "+
			"[--commit <sha>] [--build <url>] [--sbom <sha256:...>] [--install <sha256:...>] "+
			"[--root-version <n>] "+
			"[--pull <repository>]... [--location <url>]... [--schema-of-source]\n"+
			"   or: release-record --record <file> --withdraw <tag> --why <one line> "+
			"--advice wait|update|back=<tag>|stop|own [--advice-text <one line>]\n"+
			"   or: release-record --record <file> --restore <tag>\n", exitUsage)
	}
	if *ofSource {
		needed = append(needed, sourceNeeds()...)
	}
	schema, err := schemaOf(*ofSchema)
	if err != nil {
		return write(stderr, fmt.Sprintf("release-record: the source's schema: %v\n", err), exitFailure)
	}
	record, err := release.Read(*path)
	if err == nil {
		if *rootVersion > 0 && *rootVersion < record.RootVersion {
			return write(stderr, fmt.Sprintf("release-record: --root-version %d is older than the record's own, %d: "+
				"no core would take the record. Set the workflow's PUBLISHER_ROOT_VERSION to %d, or leave it unset\n",
				*rootVersion, record.RootVersion, record.RootVersion), exitFailure)
		}
		record = renamed(record, *identity, *rootVersion, locations)
		record, err = released(record, releasing{*tag, *digest, *security, pulls, needed, *built, schema}, now)
	}
	if err == nil {
		err = release.Write(*path, record)
	}
	if err != nil {
		return write(stderr, fmt.Sprintf("release-record: %v\n", err), exitFailure)
	}
	return write(stdout, fmt.Sprintf("%s: latest %s, sequence %d; %d releases named, %d with a security fix pending\n"+
		"Check the digest, then %s", *path, record.Latest, record.Sequence, len(record.Images), len(record.Pending),
		howToSign(*path)), exitSuccess)
}

// howToSign says how to sign the record at path, and check, keep and publish it.
func howToSign(path string) string {
	return fmt.Sprintf("sign it with an everyday key of the publisher root:\n"+
		"  ssh-keygen -Y sign -n %s -f <the key's stub> %s\n"+
		"and check, keep and publish it:\n"+
		"  go run ./cmd/discovery-sign check --ledger <ledger> --kind release --payload %s --publish <dir>\n",
		trust.NamespaceRelease, path, path)
}

// isParsedWithRecord parses arguments into flags, and is whether they parse, name the record's file
// at *path, once parsed, and leave nothing over.
func isParsedWithRecord(flags *flag.FlagSet, arguments []string, path *string) bool {
	return flags.Parse(arguments) == nil && *path != "" && flags.NArg() == 0
}

// renamed is record under identity, signed under rootVersion and served at locations, each given.
func renamed(record release.Record, identity string, rootVersion int64, locations []string) release.Record {
	if identity != "" {
		record.ID = identity
	}
	if rootVersion > 0 {
		record.RootVersion = rootVersion
	}
	if len(locations) > 0 {
		record.Locations = locations
	}
	return record
}

// schemaOf is the database schema of the source this program is built from when isAsked, else 0.
func schemaOf(isAsked bool) (int, error) {
	if !isAsked {
		return 0, nil
	}
	return store.SchemaVersion()
}

// provenanceFlags registers where a release came from, its --commit, --build, --sbom and --install, on
// flags, and is what they are parsed into.
func provenanceFlags(flags *flag.FlagSet) *release.Provenance {
	var built release.Provenance
	flags.StringVar(&built.Commit, "commit", "", "the git commit the release is built from, its 40 hexadecimal "+
		"digits (D810 §2); omitted, the record's own")
	flags.StringVar(&built.Build, "build", "", "the run that built the release's image, an https URL; omitted, "+
		"the record's own")
	flags.StringVar(&built.SBOM, "sbom", "", "the release's sbom.cdx.json's hash, sha256:..., as release-sbom "+
		"prints it; omitted, the record's own")
	flags.StringVar(&built.Install, "install", "", "the hash of the install script attached to the release, "+
		"sha256:... (D812 §1); omitted, none, refused once the release before named one (§2)")
	return &built
}

// sourceNeeds is what a release of this source needs of the discovery its core is enrolled with: one
// that answers the major of the protocol the core speaks to it (D586 §4).
func sourceNeeds() []string {
	return []string{fmt.Sprintf("discovery-core=%d", discoveryproto.ProtocolMajor)}
}

// releasing is the release the flags name: its tag and digest, what it fixes, where it is pulled
// from, what it needs of the discovery, as "<boundary>=<major>" pairs, and where it came from.
type releasing struct {
	tag, digest, security string
	pulls, needs          []string
	built                 release.Provenance
	// schema is the database schema the release runs, 0 when not given.
	schema int
}

// errNoInstallScript is a release with no install script after one that had one: households would
// fetch none from it (D811).
var errNoInstallScript = errors.New("the release names no install script (--install), and the release " +
	"before it did: commit deploy/bootstrap/orpheum-install.sh again, or households fetch none")

// released is record once the release is in it, needing what it needs of the discovery, a security
// release refused when it needs more than the release before it (D586 §8), and naming where it came
// from (D810 §2), refused with no install script once the release before had one (D811).
func released(record release.Record, each releasing, now time.Time) (release.Record, error) {
	needs, err := release.ParseNeeds(each.needs)
	if err != nil {
		return record, fmt.Errorf("--needs: %w", err)
	}
	if checkErr := each.built.Check(); checkErr != nil {
		return record, checkErr
	}
	previous := record.Latest
	if each.built.Install == "" && record.Provenance[previous].Install != "" && previous != each.tag {
		return record, fmt.Errorf("%s: %w", each.tag, errNoInstallScript)
	}
	next, err := record.Released(each.tag, each.digest, each.security, each.pulls, now)
	if err != nil {
		return record, err
	}
	if next, err = next.Needing(each.tag, needs, each.security != "", previous); err != nil {
		return record, err
	}
	if next, err = next.Built(each.tag, each.built); err != nil || each.schema == 0 {
		return next, err
	}
	return next.Schema(each.tag, each.schema)
}

// appendTo is a flag that appends each value it is given to values.
func appendTo(values *[]string) func(string) error {
	return func(value string) error {
		*values = append(*values, value)
		return nil
	}
}

// write writes text and returns status, or a failure when text could not be written.
func write(writer io.Writer, text string, status int) int {
	if _, err := io.WriteString(writer, text); err != nil {
		return exitFailure
	}
	return status
}
