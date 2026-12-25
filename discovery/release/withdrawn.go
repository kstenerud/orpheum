// SPDX-License-Identifier: AGPL-3.0-or-later

package release

import (
	"errors"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/discovery/trust"
)

// Withdrawal is a release the owner withdrew (D852): when, why, in a line for an admin, and what the
// owner advises an admin running it to do.
type Withdrawal struct {
	At     time.Time
	Why    string
	Advice Advice
}

// Advice is what the owner advises an admin running a withdrawn release to do, given at every
// withdrawal and never a default (D852 §3): one of the canned fixes, the owner's own words, or both.
type Advice struct {
	Kind AdviceKind
	// Back is the release to go back to, with AdviceBack alone.
	Back string
	// Words are the owner's own, one line; required with AdviceOwn, and optional with the others.
	Words string
}

// AdviceKind is one of the canned fixes, or AdviceOwn for the owner's words alone.
type AdviceKind string

// The canned fixes, and the owner's own words alone (D852 §3).
const (
	// AdviceWait is to stay on the release: a fix is coming.
	AdviceWait AdviceKind = "wait"
	// AdviceUpdate is to update to the newest release not withdrawn, which is newer. Releasing a newer
	// version gives every withdrawn release before it this advice (D852 §4).
	AdviceUpdate AdviceKind = "update"
	// AdviceBack is to go back to the older release Back.
	AdviceBack AdviceKind = "back"
	// AdviceStop is to stop the server until a fix is released.
	AdviceStop AdviceKind = "stop"
	// AdviceOwn is the owner's own words alone, in Words.
	AdviceOwn AdviceKind = "own"
)

// The withdrawal lines' keys: "withdrawn <tag> <time> <why>", "advice <tag> <kind> [<back>] [<words>]",
// and a release's database schema, "schema <tag> <version>".
const (
	withdrawnKey = "withdrawn"
	adviceKey    = "advice"
	schemaKey    = "schema"
)

// Errors Withdrawing and Restoring return.
var (
	ErrNoAdvice = errors.New("a withdrawal says what an admin should do: a canned fix, the owner's " +
		"words, or both")
	ErrNotAnAdvice = errors.New("not an advice: wait, update, back <version>, stop, or own with words")
	ErrWhyTooLong  = errors.New("why a release is withdrawn, and the owner's advice, are each one line " +
		"of 1 to 280 bytes")
	ErrNoNewerRelease  = errors.New("advising an update needs a newer release that is not withdrawn")
	ErrNotAnOlderGood  = errors.New("going back needs an older release the record names that is not withdrawn")
	ErrOnlyRelease     = errors.New("withdrawing it would leave no release that is not withdrawn")
	ErrWithdrawn       = errors.New("a withdrawn version is never released again: its fix takes a new version")
	ErrNotWithdrawn    = errors.New("the record does not name it withdrawn")
	ErrNotASchemaCount = errors.New("a release's database schema is a positive count")
)

// IsWithdrawn is whether the record names tag withdrawn.
func (record Record) IsWithdrawn(tag string) bool {
	_, isWithdrawn := record.Withdrawn[tag]
	return isWithdrawn
}

// newestGood is the newest release the record names that is not withdrawn, and whether there is one.
func (record Record) newestGood() (string, bool) {
	for _, tag := range newestFirst(slices.Collect(maps.Keys(record.Images))) {
		if !record.IsWithdrawn(tag) {
			return tag, true
		}
	}
	return "", false
}

// newestNamed is the newest release the record names, withdrawn or not: no release may be older.
func (record Record) newestNamed() string {
	tags := newestFirst(slices.Collect(maps.Keys(record.Images)))
	if len(tags) == 0 {
		return ""
	}
	return tags[0]
}

// Withdrawing is the record once tag, already named, is withdrawn at now (D852 §1): why, in a line for
// an admin, and advice, what an admin running it should do; the latest moves to the newest release
// not withdrawn, its image line kept so its digest never changes, and the sequence rises by one. A
// release already withdrawn is given the new why and advice, keeping when it was withdrawn.
func (record Record) Withdrawing(tag, why string, advice Advice, now time.Time) (Record, error) {
	if _, isNamed := record.Images[tag]; !isNamed {
		return record, fmt.Errorf("%s: %w: it names no image", tag, ErrNotARelease)
	}
	if !isOneLine(why) {
		return record, fmt.Errorf("why: %w", ErrWhyTooLong)
	}
	next := record.cloned()
	at := now.UTC().Truncate(time.Second)
	if held, isWithdrawn := record.Withdrawn[tag]; isWithdrawn {
		at = held.At
	}
	next.Withdrawn[tag] = Withdrawal{At: at, Why: why, Advice: advice}
	latest, isAny := next.newestGood()
	if !isAny {
		return record, fmt.Errorf("%s: %w", tag, ErrOnlyRelease)
	}
	if err := next.checkAdvice(tag, advice); err != nil {
		return record, err
	}
	next.Latest = latest
	return next.signedAgain(now), nil
}

// Restoring is the record once tag's withdrawal is undone (PyPI's unyank): the latest is again the
// newest release not withdrawn, and the sequence rises by one.
func (record Record) Restoring(tag string, now time.Time) (Record, error) {
	if !record.IsWithdrawn(tag) {
		return record, fmt.Errorf("%s: %w", tag, ErrNotWithdrawn)
	}
	next := record.cloned()
	delete(next.Withdrawn, tag)
	next.Latest, _ = next.newestGood()
	return next.signedAgain(now), nil
}

// checkAdvice refuses advice for withdrawn tag that is none, or that the record cannot follow: an
// update with no newer release that is not withdrawn, or going back to one that is not an older
// release named and not withdrawn.
func (record Record) checkAdvice(tag string, advice Advice) error {
	if advice.Words != "" && !isOneLine(advice.Words) {
		return fmt.Errorf("advice: %w", ErrWhyTooLong)
	}
	switch advice.Kind {
	case AdviceWait, AdviceStop:
	case AdviceOwn:
		if advice.Words == "" {
			return ErrNoAdvice
		}
	case AdviceUpdate:
		if latest, _ := record.newestGood(); !isNewer(latest, tag) {
			return fmt.Errorf("%s: %w", tag, ErrNoNewerRelease)
		}
	case AdviceBack:
		return record.checkBack(tag, advice.Back)
	case "":
		return ErrNoAdvice
	default:
		return fmt.Errorf("%q: %w", advice.Kind, ErrNotAnAdvice)
	}
	if advice.Back != "" {
		return fmt.Errorf("%s with a version: %w", advice.Kind, ErrNotAnAdvice)
	}
	return nil
}

// checkBack refuses going back from withdrawn tag to back unless back is an older release the record
// names, not withdrawn.
func (record Record) checkBack(tag, back string) error {
	if _, isNamed := record.Images[back]; !isNamed || record.IsWithdrawn(back) || !isNewer(tag, back) {
		return fmt.Errorf("%s back to %q: %w", tag, back, ErrNotAnOlderGood)
	}
	return nil
}

// advisedToUpdate is withdrawn once tag is released: releasing a newer version is the owner's advice
// to update to it, so every withdrawn release before it is advised so, the owner's words for the wait
// dropped (D852 §4).
func advisedToUpdate(withdrawn map[string]Withdrawal, tag string) {
	for each, withdrawal := range withdrawn {
		if isNewer(tag, each) {
			withdrawal.Advice = Advice{Kind: AdviceUpdate}
			withdrawn[each] = withdrawal
		}
	}
}

// isNewer is whether one is a release newer than other.
func isNewer(one, other string) bool {
	order, isRelease := Compare(one, other)
	return isRelease && order > 0
}

// isOneLine is whether text is one line of 1 to maxSummaryBytes, as a security summary is.
func isOneLine(text string) bool {
	return text != "" && len(text) <= maxSummaryBytes && !strings.Contains(text, "\n")
}

// Schema is the record once release tag, already named, runs a database of schema version (D852 §3):
// a core on a withdrawn release reads from it whether going back needs the copy kept before
// migrating.
func (record Record) Schema(tag string, version int) (Record, error) {
	if _, isNamed := record.Images[tag]; !isNamed {
		return record, fmt.Errorf("%s: %w: it names no image", tag, ErrNotARelease)
	}
	if version < 1 {
		return record, fmt.Errorf("%d: %w", version, ErrNotASchemaCount)
	}
	next := record.cloned()
	next.Schemas[tag] = version
	return next, nil
}

// cloned is record with its maps its own, each present.
func (record Record) cloned() Record {
	next := record
	next.Images, next.Pending = cloneOrNew(record.Images), cloneOrNew(record.Pending)
	next.Needs, next.Provenance = maps.Clone(record.Needs), maps.Clone(record.Provenance)
	next.Withdrawn, next.Schemas = cloneOrNew(record.Withdrawn), cloneOrNew(record.Schemas)
	return next
}

// cloneOrNew is a copy of values, an empty map for none.
func cloneOrNew[V any](values map[string]V) map[string]V {
	if values == nil {
		return map[string]V{}
	}
	return maps.Clone(values)
}

// signedAgain is record dated now, current for a month, its sequence one more.
func (record Record) signedAgain(now time.Time) Record {
	record.Sequence++
	record.Issued = now.UTC().Truncate(time.Second)
	record.Expires = record.Issued.Add(recordLasts)
	return record
}

// parseWithdrawalLines reads the withdrawn, advice and schema lines. It refuses none, as provenance's
// (D810 §3): a line a core cannot read is dropped, so that a record it cannot fully read still
// tells it of every update. A withdrawal whose advice line is dropped is told without one.
func parseWithdrawalLines(lines map[string][]string) (map[string]Withdrawal, map[string]int) {
	var withdrawn map[string]Withdrawal
	for _, line := range lines[withdrawnKey] {
		fields := strings.SplitN(line, " ", 3)
		if len(fields) != 3 {
			continue
		}
		withdrawnAt, err := trust.ParseTime(fields[1])
		if _, isRelease := parse(fields[0]); !isRelease || err != nil || withdrawn[fields[0]] != (Withdrawal{}) {
			continue
		}
		if withdrawn == nil {
			withdrawn = map[string]Withdrawal{}
		}
		withdrawn[fields[0]] = Withdrawal{At: withdrawnAt, Why: fields[2]}
	}
	for _, line := range lines[adviceKey] {
		tag, advice, isRead := parseAdvice(line)
		if withdrawal, isWithdrawn := withdrawn[tag]; isRead && isWithdrawn {
			withdrawal.Advice = advice
			withdrawn[tag] = withdrawal
		}
	}
	return withdrawn, parseSchemaLines(lines[schemaKey])
}

// parseAdvice reads an advice line, "<tag> <kind> [<back>] [<words>]", and whether it could.
func parseAdvice(line string) (string, Advice, bool) {
	tag, rest, _ := strings.Cut(line, " ")
	kind, rest, _ := strings.Cut(rest, " ")
	advice := Advice{Kind: AdviceKind(kind)}
	if advice.Kind == AdviceBack {
		advice.Back, rest, _ = strings.Cut(rest, " ")
	}
	advice.Words = rest
	switch advice.Kind {
	case AdviceWait, AdviceUpdate, AdviceStop, AdviceBack, AdviceOwn:
	default:
		return "", Advice{}, false
	}
	_, isBack := parse(advice.Back)
	return tag, advice, (advice.Kind != AdviceBack || isBack) && (advice.Kind != AdviceOwn || rest != "")
}

// parseSchemaLines reads the schema lines, "<tag> <version>"; one it cannot read is dropped.
func parseSchemaLines(lines []string) map[string]int {
	var byTag map[string]int
	for _, line := range lines {
		tag, count, _ := strings.Cut(line, " ")
		version, err := strconv.Atoi(count)
		if _, isRelease := parse(tag); !isRelease || err != nil || version < 1 {
			continue
		}
		if byTag == nil {
			byTag = map[string]int{}
		}
		byTag[tag] = version
	}
	return byTag
}

// withdrawalLines are the record's withdrawn, advice and schema lines, by key, newest release first.
func (record Record) withdrawalLines() map[string][]string {
	lines := map[string][]string{}
	for _, tag := range newestFirst(slices.Collect(maps.Keys(record.Withdrawn))) {
		withdrawal := record.Withdrawn[tag]
		lines[withdrawnKey] = append(lines[withdrawnKey], tag+" "+trust.TimeText(withdrawal.At)+" "+withdrawal.Why)
		advice := []string{tag, string(withdrawal.Advice.Kind)}
		if withdrawal.Advice.Back != "" {
			advice = append(advice, withdrawal.Advice.Back)
		}
		if withdrawal.Advice.Words != "" {
			advice = append(advice, withdrawal.Advice.Words)
		}
		if withdrawal.Advice.Kind != "" {
			lines[adviceKey] = append(lines[adviceKey], strings.Join(advice, " "))
		}
	}
	for _, tag := range newestFirst(slices.Collect(maps.Keys(record.Schemas))) {
		lines[schemaKey] = append(lines[schemaKey], tag+" "+strconv.Itoa(record.Schemas[tag]))
	}
	return lines
}

// Withdrawn is what the record tells a core whose own release is withdrawn (D852 §2).
type Withdrawn struct {
	Withdrawal
	// BackDigest is the image digest of Advice.Back, BackSchema its database schema, 0 when the
	// record does not say, and Location where it may be pulled from.
	BackDigest, Location string
	BackSchema           int
}

// withdrawnFor is what the record tells version of its own withdrawal, nil when it is not withdrawn.
func (record Record) withdrawnFor(version string) *Withdrawn {
	withdrawal, isWithdrawn := record.Withdrawn[version]
	if !isWithdrawn {
		return nil
	}
	told := &Withdrawn{Withdrawal: withdrawal}
	if back := withdrawal.Advice.Back; back != "" {
		told.BackDigest, told.BackSchema = record.Images[back], record.Schemas[back]
		if len(record.Pulls) > 0 {
			told.Location = record.Pulls[0]
		}
	}
	return told
}
