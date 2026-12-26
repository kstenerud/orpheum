// SPDX-License-Identifier: AGPL-3.0-or-later

package raises

import (
	_ "embed" // raises.json, the raises, is this package's to read
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"sync"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// Kind is a kind of work made of a file, or kept of something else, whose version is raised to make
// it again: its name in raises.json.
type Kind string

// The kinds of work a raise makes again (D649 §1).
const (
	// Probe is what the node's probe says of a file (nodeproto.ProbeVersion, D535).
	Probe Kind = "probe"
	// Trickplay is the scrub bar's pictures, as the core asks for them (trickplay.md section 1).
	Trickplay Kind = "trickplay"
	// TrickplayRecipe is how the node makes the scrub bar's pictures (nodeproto.TrickplayRecipe).
	TrickplayRecipe Kind = "trickplayRecipe"
	// PictureRecipe is how the node copies a picture into chunks (nodeproto.PictureRecipe).
	PictureRecipe Kind = "pictureRecipe"
	// QualityRecipe is how the node encodes a picture into chunks (nodeproto.QualityRecipe).
	QualityRecipe Kind = "qualityRecipe"
	// SoundRecipe is how the node encodes a sound into chunks (nodeproto.SoundRecipe).
	SoundRecipe Kind = "soundRecipe"
	// SoundCopiedRecipe is how the node copies a sound into chunks (nodeproto.SoundCopiedRecipe).
	SoundCopiedRecipe Kind = "soundCopiedRecipe"
	// LoudnessRecipe is how the node measures a sound's loudness (nodeproto.LoudnessRecipe).
	LoudnessRecipe Kind = "loudnessRecipe"
	// FrameStillRecipe is how the node makes a still of a frame (nodeproto.FrameStillRecipe).
	FrameStillRecipe Kind = "frameStillRecipe"
	// RepeatsMeasurement is how a video's sound is measured to find its intro and credits
	// (internal/core/repeats).
	RepeatsMeasurement Kind = "repeatsMeasurement"
	// SearchRules is how a title found to match nothing is searched for (internal/core/identify).
	SearchRules Kind = "searchRules"
	// ChunkRecords is the records a node's store of chunks keeps of its files
	// (internal/node/prepared).
	ChunkRecords Kind = "chunkRecords"
)

// Kinds are every kind of work a raise makes again, each listed in raises.json.
func Kinds() []Kind {
	return []Kind{
		Probe, Trickplay, TrickplayRecipe, PictureRecipe, QualityRecipe, SoundRecipe, SoundCopiedRecipe,
		LoudnessRecipe, FrameStillRecipe, RepeatsMeasurement, SearchRules, ChunkRecords,
	}
}

// What a kind of work is of, as raises.json says it: which facts its raises may concern.
const (
	// A file's work (ofFile): its raises concern its container's and main picture's facts.
	ofFile = "file"
	// A sound track's work (ofSound): its raises concern its file's facts and the track's.
	ofSound = "sound"
	// Work of no file (ofNoFile), the search rules and the node's records: its raises concern nothing.
	ofNoFile = "none"
)

// Raise is one raise of a kind's version: the version, why it was raised, and the files it
// concerns, none for every file.
type Raise struct {
	Version int    `json:"version"`
	Why     string `json:"why"`
	// Concerns are the files the raise makes the work of again, any one of them, none for every
	// file.
	Concerns []Concern `json:"concerns,omitempty"`
	// Reads, of a probe's raise alone, is what the probe raised reads again (D868 §2): ReadsOutput
	// where it changes only how what ffprobe wrote is read, which the kept output gives again without
	// opening the file, ReadsMedia where it changes how ffprobe runs, which reads the file.
	Reads string `json:"reads,omitempty"`
}

// What a probe's raise reads again (Raise.Reads, D868 §2).
const (
	// ReadsOutput is a raise of how ffprobe's output is read: the output kept gives the probe again.
	ReadsOutput = "output"
	// ReadsMedia is a raise of how ffprobe runs, or of a run added: the file is read again.
	ReadsMedia = "media"
)

// Concern is files a raise makes again: those each of whose named facts is one of its values. A
// value "" is a fact the file does not have (a fact is none at its zero value).
type Concern struct {
	Facts map[string][]string `json:"facts"`
}

// kindRaises are one kind's raises, as raises.json lists them, oldest first.
type kindRaises struct {
	What   string  `json:"what"`
	Of     string  `json:"of"`
	Raises []Raise `json:"raises"`
}

// raisesDocument is raises.json.
type raisesDocument struct {
	Kinds map[Kind]kindRaises `json:"kinds"`
}

// shippedJSON is the raises this build was made with (D649 §1): data, so a concern can be printed,
// logged and checked, and the release script reads it too.
//
//go:embed raises.json
var shippedJSON []byte

// shipped is raises.json, read once, or why it could not be: Check says.
//
//nolint:gochecknoglobals // the raises are constant, read from the embedded file once and never written
var shipped = sync.OnceValues(func() (raisesDocument, error) { return readRaises(shippedJSON) })

// Check is nil when raises.json is whole and right (readRaises), else why not. The file is built
// into the binary, so TestRaises_VersionsRiseAndTheFirstConcernsEveryFile, which asks, holds it for
// every build: no start asks again.
func Check() error {
	_, err := shipped()
	return err
}

// shippedRaises are raises.json's raises; none when it is not right, which Check refuses at start.
func shippedRaises() raisesDocument {
	document, err := shipped()
	if err != nil {
		return raisesDocument{}
	}
	return document
}

// readRaises reads a document of raises strictly and checks it: every kind listed, and only those;
// each with what it is, what it is of, and its raises, their versions rising from a first that
// concerns every file; each raise saying why; and each concern naming facts its kind's work can
// concern, with values of their form. A field it does not know, or one left empty, is refused.
func readRaises(text []byte) (raisesDocument, error) {
	var document raisesDocument
	if err := strictjson.Unmarshal(text, &document); err != nil {
		return raisesDocument{}, fmt.Errorf("read raises.json: %w", err)
	}
	if err := refuseUnknownFields(text, document); err != nil {
		return raisesDocument{}, err
	}
	var problems []error
	for _, kind := range Kinds() {
		raises, isListed := document.Kinds[kind]
		if !isListed {
			problems = append(problems, fmt.Errorf("raises.json lists no raises of %s", kind))
			continue
		}
		problems = append(problems, checkKind(kind, raises)...)
	}
	for kind := range document.Kinds {
		if !slices.Contains(Kinds(), kind) {
			problems = append(problems, fmt.Errorf("raises.json lists %s, which is no kind of work", kind))
		}
	}
	if err := errors.Join(problems...); err != nil {
		return raisesDocument{}, err
	}
	return document, nil
}

// refuseUnknownFields refuses a document holding what its reading did not keep: a field misnamed
// ("concern" for "concerns") would otherwise concern every file without a word.
func refuseUnknownFields(text []byte, document raisesDocument) error {
	kept, err := json.Marshal(document)
	if err != nil {
		return fmt.Errorf("write raises.json again: %w", err)
	}
	var given, keptAgain any
	if err := strictjson.Unmarshal(text, &given); err != nil {
		return fmt.Errorf("read raises.json: %w", err)
	}
	if err := strictjson.Unmarshal(kept, &keptAgain); err != nil {
		return fmt.Errorf("read raises.json again: %w", err)
	}
	if !reflect.DeepEqual(given, keptAgain) {
		return errors.New("raises.json holds a field no raise has, or an empty list of concerns")
	}
	return nil
}

// checkKind checks one kind's raises.
func checkKind(kind Kind, raises kindRaises) []error {
	var problems []error
	if strings.TrimSpace(raises.What) == "" {
		problems = append(problems, fmt.Errorf("%s does not say what it is", kind))
	}
	if !slices.Contains([]string{ofFile, ofSound, ofNoFile}, raises.Of) {
		problems = append(problems, fmt.Errorf("%s is of %q; want %q, %q or %q", kind, raises.Of,
			ofFile, ofSound, ofNoFile))
	}
	if len(raises.Raises) == 0 {
		return append(problems, fmt.Errorf("%s has no raise", kind))
	}
	if first := raises.Raises[0]; first.Version < 1 || len(first.Concerns) > 0 {
		problems = append(problems, fmt.Errorf("%s's first raise is version %d, concerning %s; it must be 1 or "+
			"more and concern every file", kind, first.Version, first.ConcernText()))
	}
	for place, raise := range raises.Raises {
		if strings.TrimSpace(raise.Why) == "" {
			problems = append(problems, fmt.Errorf("%s's raise to %d does not say why", kind, raise.Version))
		}
		if place > 0 && raise.Version <= raises.Raises[place-1].Version {
			problems = append(problems, fmt.Errorf("%s's raise to %d follows one to %d; versions rise", kind,
				raise.Version, raises.Raises[place-1].Version))
		}
		if raises.Of == ofNoFile && len(raise.Concerns) > 0 {
			problems = append(problems, fmt.Errorf("%s's raise to %d concerns files, but %s is of no file", kind,
				raise.Version, kind))
		}
		for _, concern := range raise.Concerns {
			problems = append(problems, checkConcern(kind, raise.Version, concern, FactNames(raises.Of == ofSound))...)
		}
		problems = append(problems, checkReads(kind, raise)...)
	}
	return problems
}

// checkReads checks that a probe's raise says what it reads again, the output kept or the media, and
// that no other kind's raise says it (D868 §2).
func checkReads(kind Kind, raise Raise) []error {
	switch {
	case kind == Probe && raise.Reads != ReadsOutput && raise.Reads != ReadsMedia:
		return []error{fmt.Errorf("%s's raise to %d reads %q again; want %q or %q", kind, raise.Version, raise.Reads,
			ReadsOutput, ReadsMedia)}
	case kind != Probe && raise.Reads != "":
		return []error{fmt.Errorf("%s's raise to %d says it reads %q again, but only a probe's raise says what it "+
			"reads", kind, raise.Version, raise.Reads)}
	}
	return nil
}

// checkConcern checks that a concern names facts its kind's work can concern, each with values of
// its form.
func checkConcern(kind Kind, version int, concern Concern, names map[string]FactForm) []error {
	if len(concern.Facts) == 0 {
		return []error{fmt.Errorf("%s's raise to %d has a concern naming no fact", kind, version)}
	}
	var problems []error
	for _, name := range sortedNames(concern.Facts) {
		form, isNamed := names[name]
		values := concern.Facts[name]
		switch {
		case !isNamed:
			problems = append(problems, fmt.Errorf("%s's raise to %d names %s, which is no fact its work is "+
				"made from", kind, version, name))
		case len(values) == 0:
			problems = append(problems, fmt.Errorf("%s's raise to %d names %s with no value", kind, version, name))
		}
		for _, value := range values {
			if !isOfForm(value, form) {
				problems = append(problems, fmt.Errorf("%s's raise to %d gives %s the value %q, which it cannot "+
					"have", kind, version, name, value))
			}
		}
	}
	return problems
}

// isOfForm is whether a concern's value is one a fact of form can have: "" (none) for any, a
// positive or negative whole number for a number, "true" for a switch, any word for text or a list.
func isOfForm(value string, form FactForm) bool {
	if value == "" {
		return true
	}
	switch form {
	case FactNumber:
		number, err := strconv.ParseInt(value, 10, 64)
		return err == nil && number != 0 && strconv.FormatInt(number, 10) == value
	case FactSwitch:
		return value == "true"
	case FactText, FactList:
	}
	return true
}

// Newest is the newest version of a kind: what work of it is made at now. 0 for a kind raises.json
// does not list, which Check refuses.
func Newest(kind Kind) int { return shippedRaises().newest(kind) }

// Wanted is the version a file's work of kind is wanted at: the newest raise that concerns it, by
// its facts (FactsOf, FactsOfSound for a sound's), never below the first, which concerns every
// file. Work kept at it or later is current (D649 §1).
func Wanted(kind Kind, facts Facts) int { return shippedRaises().wanted(kind, facts) }

// Owed is whether a file's work of kind, kept at version kept, is to be made again: kept below
// what is wanted of it (Wanted).
func Owed(kind Kind, facts Facts, kept int) bool { return kept < Wanted(kind, facts) }

// Since are a kind's raises newer than version, oldest first: what a release or a start says it
// redoes (D649 §6).
func Since(kind Kind, version int) []Raise { return shippedRaises().since(kind, version) }

// What is what a kind of work is, in a person's words, as raises.json says it.
func What(kind Kind) string { return shippedRaises().Kinds[kind].What }

// newest is a kind's newest version, 0 for one not listed.
func (document raisesDocument) newest(kind Kind) int {
	raises := document.Kinds[kind].Raises
	if len(raises) == 0 {
		return 0
	}
	return raises[len(raises)-1].Version
}

// wanted is the version of the newest raise of kind that concerns a file of facts.
func (document raisesDocument) wanted(kind Kind, facts Facts) int {
	raises := document.Kinds[kind].Raises
	for _, raise := range slices.Backward(raises) {
		if raise.concerns(facts) {
			return raise.Version
		}
	}
	return 0
}

// since are kind's raises newer than version.
func (document raisesDocument) since(kind Kind, version int) []Raise {
	var newer []Raise
	for _, raise := range document.Kinds[kind].Raises {
		if raise.Version > version {
			newer = append(newer, raise)
		}
	}
	return newer
}

// concerns is whether the raise makes again the work of a file of facts: every file where it names
// none, else one any of its concerns matches.
func (raise Raise) concerns(facts Facts) bool {
	if len(raise.Concerns) == 0 {
		return true
	}
	return slices.ContainsFunc(raise.Concerns, func(concern Concern) bool { return concern.matches(facts) })
}

// matches is whether each fact the concern names is, in facts, one of its values: a list's any
// member, and "" a fact the file does not have.
func (concern Concern) matches(facts Facts) bool {
	for name, wanted := range concern.Facts {
		values := factValues(facts, name)
		if len(values) == 0 {
			values = []string{""}
		}
		if !slices.ContainsFunc(values, func(value string) bool { return slices.Contains(wanted, value) }) {
			return false
		}
	}
	return true
}

// ConcernText is which files the raise makes the work of again, in words: "every file", or each
// concern's facts and values, "files whose picture.video.fieldOrder is tt or bb and whose
// format.formatNames has mpegts; or files whose …".
func (raise Raise) ConcernText() string {
	if len(raise.Concerns) == 0 {
		return "every file"
	}
	clauses := make([]string, 0, len(raise.Concerns))
	for _, concern := range raise.Concerns {
		clauses = append(clauses, concern.text())
	}
	return strings.Join(clauses, "; or ")
}

// text is the concern in words: "files whose picture.codec is mpeg2video or h264 and whose
// format.formatNames has mpegts".
func (concern Concern) text() string {
	names := FactNames(true)
	parts := make([]string, 0, len(concern.Facts))
	for _, name := range sortedNames(concern.Facts) {
		verb := "is"
		if names[name] == FactList {
			verb = "has"
		}
		values := make([]string, 0, len(concern.Facts[name]))
		for _, value := range concern.Facts[name] {
			values = append(values, saidValue(value))
		}
		parts = append(parts, "whose "+name+" "+verb+" "+strings.Join(values, " or "))
	}
	return "files " + strings.Join(parts, " and ")
}

// saidValue is a concern's value as it is said: "" is "none".
func saidValue(value string) string {
	if value == "" {
		return "none"
	}
	return value
}
