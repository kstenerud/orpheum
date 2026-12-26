// SPDX-License-Identifier: AGPL-3.0-or-later

package raises

import (
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// TestRaises_EachKindsNewestIsItsConstant: the node's protocol says the probe's and each recipe's
// version as a constant, which can hold no logic; each is its kind's newest raise, so a raise made
// in one fails here until made in the other.
func TestRaises_EachKindsNewestIsItsConstant(t *testing.T) {
	t.Parallel()
	//exhaustive:ignore // the other kinds' versions are said nowhere but here, which the loop below checks.
	constants := map[Kind]int{
		Probe:             nodeproto.ProbeVersion,
		TrickplayRecipe:   nodeproto.TrickplayRecipe,
		PictureRecipe:     nodeproto.PictureRecipe,
		QualityRecipe:     nodeproto.QualityRecipe,
		SoundRecipe:       nodeproto.SoundRecipe,
		SoundCopiedRecipe: nodeproto.SoundCopiedRecipe,
		LoudnessRecipe:    nodeproto.LoudnessRecipe,
		FrameStillRecipe:  nodeproto.FrameStillRecipe,
	}
	for kind, constant := range constants {
		if got := Newest(kind); got != constant {
			t.Errorf("Newest(%s) = %d; the constant says %d: raise both", kind, got, constant)
		}
	}
	// The rest read their version from here; each has one.
	for _, kind := range Kinds() {
		if Newest(kind) < 1 {
			t.Errorf("Newest(%s) = %d; want a version", kind, Newest(kind))
		}
	}
}

// TestRaises_VersionsRiseAndTheFirstConcernsEveryFile: the shipped raises are right, and a list
// whose versions fall, whose first concerns some files, or which lists a kind that is none, an
// empty what or a misnamed field, is refused.
func TestRaises_VersionsRiseAndTheFirstConcernsEveryFile(t *testing.T) {
	t.Parallel()
	if err := Check(); err != nil {
		t.Fatalf("raises.json: %v", err)
	}
	cases := map[string]struct{ kind, wantErr string }{
		"falling": {
			kind: `"trickplay": {"what": "w", "of": "file", "raises": [{"version": 1, "why": "a"}, ` +
				`{"version": 3, "why": "b"}, {"version": 2, "why": "c"}]}`,
			wantErr: "versions rise",
		},
		"first concerns some": {
			kind: `"trickplay": {"what": "w", "of": "file", "raises": [{"version": 1, "why": "a", ` +
				`"concerns": [{"facts": {"picture.codec": ["h264"]}}]}]}`,
			wantErr: "concern every file",
		},
		"no why": {
			kind: `"trickplay": {"what": "w", "of": "file", "raises": [{"version": 1, "why": ""}]}`, wantErr: "why",
		},
		"no what": {
			kind: `"trickplay": {"what": " ", "of": "file", "raises": [{"version": 1, "why": "a"}]}`, wantErr: "what",
		},
		"misnamed field": {
			kind: `"trickplay": {"what": "w", "of": "file", "raises": [{"version": 1, "why": "a"}, ` +
				`{"version": 2, "why": "b", "concern": [{"facts": {"picture.codec": ["h264"]}}]}]}`,
			wantErr: "a field no raise has",
		},
		"no kind": {
			kind: `"trickplay": {"what": "w", "of": "file", "raises": [{"version": 1, "why": "a"}]}, ` +
				`"thumbnails": {"what": "w", "of": "file", "raises": [{"version": 1, "why": "a"}]}`,
			wantErr: "no kind of work",
		},
	}
	for name, each := range cases {
		_, err := readRaises(withKind(t, each.kind))
		if err == nil || !strings.Contains(err.Error(), each.wantErr) {
			t.Errorf("%s: readRaises = %v; want an error saying %q", name, err, each.wantErr)
		}
	}
	listed := withKind(t, `"trickplay": {"what": "w", "of": "file", "raises": [{"version": 1, "why": "a"}]}`)
	if _, err := readRaises([]byte(strings.Replace(string(listed), `"chunkRecords"`, `"unlisted"`, 1))); err == nil ||
		!strings.Contains(err.Error(), "lists no raises of chunkRecords") {
		t.Errorf("a kind left out: readRaises = %v; want it named", err)
	}
}

// TestRaises_AConcernNamesOnlyFactsAProbeHas: a concern names a fact as Facts names it, of the parts
// its kind's work is of, with values of its form; the names are the ones a probe's facts carry.
func TestRaises_AConcernNamesOnlyFactsAProbeHas(t *testing.T) {
	t.Parallel()
	refused := map[string]string{
		"a fact no probe has":       `"picture.video.colour": ["bt709"]`,
		"a stream by its number":    `"stream 0.codec": ["h264"]`,
		"a sound of a file's work":  `"sound.codec": ["aac"]`,
		"a word for a number":       `"picture.video.width": ["wide"]`,
		"a zero for a number":       `"picture.video.width": ["0"]`,
		"false for a switch":        `"picture.video.needsRetiming": ["false"]`,
		"a fact with no value":      `"picture.codec": []`,
		"the attachment of a video": `"picture.attachment.filename": ["a"]`,
	}
	for name, facts := range refused {
		kind := `"trickplay": {"what": "w", "of": "file", "raises": [{"version": 1, "why": "a"}, ` +
			`{"version": 2, "why": "b", "concerns": [{"facts": {` + facts + `}}]}]}`
		if _, err := readRaises(withKind(t, kind)); err == nil {
			t.Errorf("%s: readRaises took %s", name, facts)
		}
	}
	taken := `"loudnessRecipe": {"what": "w", "of": "sound", "raises": [{"version": 1, "why": "a"}, ` +
		`{"version": 2, "why": "b", "concerns": [{"facts": {"sound.audio.channelLayout": ["5.1(side)"], ` +
		`"picture.video.fieldOrder": ["tt", ""], "format.formatNames": ["mpegts"], "picture.video.width": ["1920"], ` +
		`"picture.video.needsRetiming": ["true"]}}]}]}`
	if _, err := readRaises(withKind(t, taken)); err != nil {
		t.Errorf("readRaises refused a sound's concern of facts a probe has: %v", err)
	}
	// Each name a probe's facts carry is one FactNames lists, so a concern can name what a probe says.
	probe := everyFactProbe()
	facts, err := FactsOfSound(probe, 1)
	if err != nil {
		t.Fatal(err)
	}
	names := FactNames(true)
	for name := range facts {
		if _, isNamed := names[name]; !isNamed {
			t.Errorf("a probe's fact %s is no name FactNames lists", name)
		}
	}
	if len(facts) < 20 {
		t.Errorf("FactsOfSound gave %d facts of a probe with every fact; want them all: %v", len(facts), facts)
	}
}

// TestRaises_AKindThatIsNotAFilesTakesNoConcern: the search rules and the node's records are of no
// file, so a raise of them can only concern everything.
func TestRaises_AKindThatIsNotAFilesTakesNoConcern(t *testing.T) {
	t.Parallel()
	kind := `"searchRules": {"what": "w", "of": "none", "raises": [{"version": 1, "why": "a"}, ` +
		`{"version": 2, "why": "b", "concerns": [{"facts": {"format.formatNames": ["mpegts"]}}]}]}`
	if _, err := readRaises(withKind(t, kind)); err == nil || !strings.Contains(err.Error(), "of no file") {
		t.Errorf("readRaises = %v; want a concern of a kind of no file refused", err)
	}
	for _, kind := range []Kind{SearchRules, ChunkRecords} {
		if of := shippedRaises().Kinds[kind].Of; of != ofNoFile {
			t.Errorf("%s is of %q; want %q", kind, of, ofNoFile)
		}
	}
}

// withKind is a document of raises with each kind's one first raise, but the kinds given, as their
// JSON members.
func withKind(t *testing.T, given string) []byte {
	t.Helper()
	members := []string{given}
	for _, kind := range Kinds() {
		if strings.Contains(given, `"`+string(kind)+`"`) {
			continue
		}
		reads := ""
		if kind == Probe {
			reads = `, "reads": "media"`
		}
		members = append(members,
			`"`+string(kind)+`": {"what": "w", "of": "file", "raises": [{"version": 1, "why": "a"`+reads+`}]}`)
	}
	return []byte(`{"kinds": {` + strings.Join(members, ", ") + `}}`)
}

// everyFactProbe is a probe with every fact of its container, its picture and its sound set.
func everyFactProbe() nodeproto.Probe {
	return nodeproto.Probe{
		Version: nodeproto.ProbeVersion,
		Format: nodeproto.ProbeFormat{
			FormatNames: []string{"mov", "mp4"}, DurationMs: 5_400_000, BitRateKbps: 4_000, ContainerTitle: "a",
			RecordedAtMs: 1, Disc: &nodeproto.ProbeDisc{Kind: "dvd", TitleNumber: 1},
		},
		Streams: []nodeproto.ProbeStream{
			{
				StreamIndex: 0, Kind: "video", Codec: "h264", CodecProfile: "High", ContainerLanguage: "eng",
				Language: "en", ContainerTitle: "p", Disposition: []string{"default"}, DurationMs: 1, DataEndMs: 1,
				BitRateKbps: 1, Video: nodeproto.ProbeVideo{
					Width: 1920, Height: 1080, PixelFormat: "yuv420p", FrameRate: "24000/1001", ColorTransfer: "bt709",
					ColorPrimaries: "bt709", SampleAspectWidth: 1, SampleAspectHeight: 1, FieldOrder: "tt",
					NeedsRetiming: true,
				},
			},
			{
				StreamIndex: 1, Kind: "audio", Codec: "ac3", Audio: nodeproto.ProbeAudio{
					ChannelCount: 6, ChannelLayout: "5.1(side)", SampleRateHz: 48_000, FirstPacketStretchMs: 1,
				},
			},
		},
	}
}
