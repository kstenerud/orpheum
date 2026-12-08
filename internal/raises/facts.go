// SPDX-License-Identifier: AGPL-3.0-or-later

package raises

import (
	"encoding/json"
	"fmt"
	"maps"
	"reflect"
	"slices"
	"strings"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// Facts are what a probe says of a file, each by its name and as its JSON: "format.durationMs" is
// "5400000", "picture.video.fieldOrder" is "\"tt\"". A list is one fact, its JSON; a fact at its zero
// value is none, so a probe kept before a fact was added has the same facts as one read since. It is
// the one flattening of a probe into named facts: what a probe read again changed of a file
// (internal/core/library's derived.go) and what a raise concerns are both said in it.
type Facts map[string]string

// The parts of a file a concern names facts of, each the first part of a fact's name.
const (
	// PartFormat is the file's container: "format.formatNames".
	PartFormat = "format"
	// PartPicture is the file's main picture (MainPicture): "picture.codec", "picture.video.width".
	PartPicture = "picture"
	// PartSound is one of the file's sound tracks, the one asked of (FactsOfSound): "sound.codec",
	// "sound.audio.channelLayout".
	PartSound = "sound"
)

// The kinds of a stream a probe says, as it says them.
const (
	streamKindVideo = "video"
	streamKindAudio = "audio"
)

// coverDisposition marks a picture stream that is a cover, not the film's picture.
const coverDisposition = "attached_pic"

// MainPicture is a file's picture: its first video stream that is not a cover. It is the one choice
// of it, which the core's decide.MainVideo is and whose facts a raise concerns.
func MainPicture(probe nodeproto.Probe) (nodeproto.ProbeStream, bool) {
	for _, stream := range probe.Streams {
		if stream.Kind == streamKindVideo && !slices.Contains(stream.Disposition, coverDisposition) {
			return stream, true
		}
	}
	return nodeproto.ProbeStream{}, false
}

// FactsOf are a file's facts as a raise of a kind of a file's work concerns them: its container's,
// under "format.", and its main picture's (MainPicture), under "picture.", none for a file without
// one.
func FactsOf(probe nodeproto.Probe) (Facts, error) {
	facts := Facts{}
	if err := AddFacts(facts, PartFormat+".", probe.Format); err != nil {
		return nil, err
	}
	if picture, has := MainPicture(probe); has {
		if err := AddFacts(facts, PartPicture+".", picture); err != nil {
			return nil, err
		}
	}
	return facts, nil
}

// FactsOfSound are a file's facts as a raise of a kind of a sound track's work concerns them: the
// file's (FactsOf), and the facts of its audio stream of streamIndex under "sound.", none where it
// has no such stream.
func FactsOfSound(probe nodeproto.Probe, streamIndex int) (Facts, error) {
	facts, err := FactsOf(probe)
	if err != nil {
		return nil, err
	}
	for _, stream := range probe.Streams {
		if stream.StreamIndex == streamIndex && stream.Kind == streamKindAudio {
			if err := AddFacts(facts, PartSound+".", stream); err != nil {
				return nil, err
			}
		}
	}
	return facts, nil
}

// FactsOfPart are the facts of value, a part of a probe (its format, a stream), by their names
// within it: "codec", "video.width".
func FactsOfPart(value any) (Facts, error) {
	facts := Facts{}
	return facts, AddFacts(facts, "", value)
}

// AddFacts adds the facts of value, a part of a probe, to facts, each name after prefix.
func AddFacts(facts Facts, prefix string, value any) error {
	encoded, err := json.Marshal(value)
	if err != nil {
		return fmt.Errorf("encode a probe's facts: %w", err)
	}
	var decoded any
	if err := strictjson.Unmarshal(encoded, &decoded); err != nil {
		return fmt.Errorf("read a probe's facts: %w", err)
	}
	return flattenFacts(facts, prefix, decoded)
}

// flattenFacts names each fact of a decoded JSON value, each as its JSON: an object's by its fields,
// anything else as itself, and none at its zero value.
func flattenFacts(facts Facts, name string, value any) error {
	switch typed := value.(type) {
	case map[string]any:
		for field, inner := range typed {
			if err := flattenFacts(facts, name+field+".", inner); err != nil {
				return err
			}
		}
		return nil
	case nil:
		return nil
	case string, bool, float64, []any:
		if isZeroFact(typed) {
			return nil
		}
	}
	encoded, err := json.Marshal(value)
	if err != nil {
		return fmt.Errorf("encode a probe's fact %s: %w", name, err)
	}
	facts[strings.TrimSuffix(name, ".")] = string(encoded)
	return nil
}

// isZeroFact is whether a decoded JSON value is its kind's zero: no fact.
func isZeroFact(value any) bool {
	switch typed := value.(type) {
	case string:
		return typed == ""
	case bool:
		return !typed
	case float64:
		return typed == 0
	case []any:
		return len(typed) == 0
	}
	return false
}

// FactForm is what a fact's values are, which says what a concern may list for it.
type FactForm int

const (
	// FactText is a word or a name: a concern lists it as it is ("h264", "tt").
	FactText FactForm = iota
	// FactNumber is a whole number: a concern lists it in decimal ("1920").
	FactNumber
	// FactSwitch is true or not: a concern lists "true".
	FactSwitch
	// FactList is a list of words: a concern's value matches when the list holds it ("mpegts" of
	// formatNames "mov,mp4,m4a,3gp,3g2,mj2" as a list).
	FactList
)

// FactNames are the facts a concern may name, each with its form, for the parts a kind of work is
// of: the container's and the main picture's for a file's work, the sound's too for a sound's. They
// are read from the probe's own types, so a fact the probe gains is one a concern may name.
func FactNames(isOfSound bool) map[string]FactForm {
	names := map[string]FactForm{}
	addFactNames(names, PartFormat+".", reflect.TypeFor[nodeproto.ProbeFormat](), nil)
	addFactNames(names, PartPicture+".", reflect.TypeFor[nodeproto.ProbeStream](), []string{"audio", "attachment"})
	if isOfSound {
		addFactNames(names, PartSound+".", reflect.TypeFor[nodeproto.ProbeStream](), []string{"video", "attachment"})
	}
	return names
}

// addFactNames adds the names of the facts of a struct type to names, each after prefix, but for
// the fields named in leftOut, by their JSON names.
func addFactNames(names map[string]FactForm, prefix string, of reflect.Type, leftOut []string) {
	for field := range of.Fields() {
		name, _, _ := strings.Cut(field.Tag.Get("json"), ",")
		if name == "" || name == "-" || slices.Contains(leftOut, name) {
			continue
		}
		fieldType := field.Type
		if fieldType.Kind() == reflect.Pointer {
			fieldType = fieldType.Elem()
		}
		if fieldType.Kind() == reflect.Struct {
			addFactNames(names, prefix+name+".", fieldType, nil)
			continue
		}
		names[prefix+name] = formOf(fieldType.Kind())
	}
}

// formOf is the form of a fact of a field of kind: a probe's fields are whole numbers, switches,
// lists and words.
func formOf(kind reflect.Kind) FactForm {
	if kind == reflect.Int || kind == reflect.Int64 {
		return FactNumber
	}
	if kind == reflect.Bool {
		return FactSwitch
	}
	if kind == reflect.Slice {
		return FactList
	}
	return FactText
}

// factValues are a fact's values as a concern compares them: a word as itself, a number in decimal,
// a switch as "true", a list as each of its members; none for a fact the file does not have.
func factValues(facts Facts, name string) []string {
	encoded, has := facts[name]
	if !has {
		return nil
	}
	var decoded any
	if err := strictjson.Unmarshal([]byte(encoded), &decoded); err != nil {
		return []string{encoded}
	}
	members, isList := decoded.([]any)
	if !isList {
		members = []any{decoded}
	}
	values := make([]string, 0, len(members))
	for _, member := range members {
		if text, isText := member.(string); isText {
			values = append(values, text)
			continue
		}
		written, err := json.Marshal(member)
		if err != nil {
			continue
		}
		values = append(values, string(written))
	}
	return values
}

// sortedNames are a concern's fact names in order, so it is said and checked alike each time.
func sortedNames(facts map[string][]string) []string {
	return slices.Sorted(maps.Keys(facts))
}
