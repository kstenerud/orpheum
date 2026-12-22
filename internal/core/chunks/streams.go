// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/internal/core/chunks/qualities"
	"github.com/kstenerud/orpheum/internal/core/decide"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/raises"
)

// Stream is one thing a film is cut into on its grid (chunks.md §1): its picture copied, its
// picture encoded at one of the qualities, one audio track's standard or boosted stereo mix, or one
// audio track copied as it is (D368 §1).
type Stream struct {
	Kind nodeproto.ChunkStreamKind
	// Quality is a StreamQuality's bit rate and height.
	Quality qualities.Quality
	// AudioTrackIndex is a StreamSound's or a StreamSoundCopied's track: its place among the film's
	// audio tracks.
	AudioTrackIndex int
	// IsBoosted is whether a StreamSound is the track's mix with the dialogue boost (D217 §3).
	IsBoosted bool
	// SoundRangeMode is the range a StreamSound is made at: the full range, the zero value, or narrowed,
	// at light compression or night mode (D336 §2, §5). A store of its own.
	SoundRangeMode nodeproto.SoundRangeMode
	// SoundKbps is a StreamSound's AAC bit rate: chunkSoundKbps, part of its name so a change makes
	// a store of its own.
	SoundKbps int
	// IsUnlevelled is whether a StreamSound was offered before its film's loudness was measured, as a
	// film cut from its file's index is (D259 §2): it plays as it is, from a store of its own, so a
	// levelled chunk never follows an unlevelled one in a store, and a later playback gets the levelled.
	IsUnlevelled bool
	// IsAtOwnLevel is whether a StreamSound is made as loud as its track's own sound, which its
	// playback's top quality plays copied (D368 §1), and not levelled: a player stepping between the
	// two hears one level, which its own gain then levels (D226 §4). A store of its own.
	IsAtOwnLevel bool
}

// pictureStreamName is the name of the stream that is the source's picture, copied.
const pictureStreamName = "picture"

// IsCopiedPicture is whether a stream named streamName is the source's picture, copied: what a play
// on its ladder that drops frames has its film sampled for fields by (D676 §2).
func IsCopiedPicture(streamName string) bool {
	return streamName == pictureStreamName
}

// Name is the stream's name in its playlist's path and its store's directory: "picture";
// "q<kbps>k<height>p" for a quality, such as q1200k480p; "sound<track>-<kbps>k" for a track's
// standard mix and "sound<track>-boost-<kbps>k" for its boosted one, such as sound0-boost-96k, with
// "-light" or "-night" before the rate when made at a narrowed range, such as sound0-boost-night-96k,
// each ending "-raw" when unlevelled or "-ownlevel" when as loud as the track's own sound; and
// "sound<track>-own" for the track copied as it is.
func (stream Stream) Name() string {
	switch stream.Kind {
	case nodeproto.StreamQuality:
		return "q" + strconv.Itoa(stream.Quality.Kbps) + "k" + strconv.Itoa(stream.Quality.Height) + "p"
	case nodeproto.StreamSound:
		name := "sound" + strconv.Itoa(stream.AudioTrackIndex)
		if stream.IsBoosted {
			name += "-boost"
		}
		if stream.SoundRangeMode != nodeproto.SoundRangeModeFull {
			name += "-" + string(stream.SoundRangeMode)
		}
		name += "-" + strconv.Itoa(stream.SoundKbps) + "k"
		switch {
		case stream.IsUnlevelled:
			name += "-raw"
		case stream.IsAtOwnLevel:
			name += "-ownlevel"
		}
		return name
	case nodeproto.StreamSoundCopied:
		return "sound" + strconv.Itoa(stream.AudioTrackIndex) + "-own"
	case nodeproto.StreamPicture:
	}
	return pictureStreamName
}

// streamNamePattern is the shape of every stream's name: the picture, a quality, a sound made, or a
// sound copied.
var streamNamePattern = regexp.MustCompile(`^(?:picture|q([1-9]\d{0,5})k([1-9]\d{0,4})p|` +
	`sound(0|[1-9]\d{0,2})(?:(-own)|(-boost)?-([1-9]\d{1,2})k(-raw|-ownlevel)?|` +
	`(-boost)?-(light|night)-([1-9]\d{1,2})k(-raw)?))$`)

// StreamNamed is the stream a name names, or false for a name not of a stream's shape. Whether the
// film has that stream, a quality in the setting or a track it has, is not its to say.
func StreamNamed(name string) (Stream, bool) {
	match := streamNamePattern.FindStringSubmatch(name)
	switch {
	case match == nil:
		return Stream{}, false
	case match[1] != "":
		kbps, kbpsErr := strconv.Atoi(match[1])
		height, heightErr := strconv.Atoi(match[2])
		if kbpsErr != nil || heightErr != nil {
			return Stream{}, false
		}
		return Stream{Kind: nodeproto.StreamQuality, Quality: qualities.Quality{Kbps: kbps, Height: height}}, true
	case match[3] != "" && match[4] != "":
		track, err := strconv.Atoi(match[3])
		if err != nil {
			return Stream{}, false
		}
		return Stream{Kind: nodeproto.StreamSoundCopied, AudioTrackIndex: track}, true
	case match[3] != "" && match[9] != "":
		return soundAtRangeNamed(match[3], match[8] != "", match[9], match[10], match[11] != "")
	case match[3] != "":
		track, trackErr := strconv.Atoi(match[3])
		kbps, kbpsErr := strconv.Atoi(match[6])
		if trackErr != nil || kbpsErr != nil {
			return Stream{}, false
		}
		return Stream{
			Kind: nodeproto.StreamSound, AudioTrackIndex: track, IsBoosted: match[5] != "", SoundKbps: kbps,
			IsUnlevelled: match[7] == "-raw", IsAtOwnLevel: match[7] == "-ownlevel",
		}, true
	}
	return Stream{Kind: nodeproto.StreamPicture}, true
}

// soundAtRangeNamed is the sound a name made at a narrowed range names: its track, its boost, its
// range, its rate and whether it is unlevelled. A sound made at a narrowed range is never at its
// track's own level, as no sound of its playback plays copied (offerOf).
func soundAtRangeNamed(
	trackName string, isBoosted bool, soundRangeMode, kbpsName string, isUnlevelled bool,
) (Stream, bool) {
	track, trackErr := strconv.Atoi(trackName)
	kbps, kbpsErr := strconv.Atoi(kbpsName)
	if trackErr != nil || kbpsErr != nil {
		return Stream{}, false
	}
	return Stream{
		Kind: nodeproto.StreamSound, AudioTrackIndex: track, IsBoosted: isBoosted,
		SoundRangeMode: nodeproto.SoundRangeMode(soundRangeMode), SoundKbps: kbps, IsUnlevelled: isUnlevelled,
	}, true
}

// gridIDHexLength is how many hex characters of the hash of a grid name it: 64 bits, which two of
// one film's grids never share by chance.
const gridIDHexLength = 16

// ID names the grid: the first 16 hex characters of the SHA-256 of its starts and the film's length,
// written as "durationMs=<ms>;startsMs=<ms>,<ms>,...". A film whose grid changes, its keyframes read
// again or the segment length changed, has its chunks made into new stores.
func (grid Grid) ID() string {
	starts := make([]string, 0, len(grid.StartsMs))
	for _, start := range grid.StartsMs {
		starts = append(starts, strconv.FormatInt(start, 10))
	}
	written := "durationMs=" + strconv.FormatInt(grid.FilmDurationMs, 10) + ";startsMs=" + strings.Join(starts, ",")
	return hashed(written)
}

// StoreDir is the directory, under the node's prepared directory, of the store of one stream of a
// film: "<file_id>/chunks-<stream>/<store_key>" (nodeproto.MakeChunks.StoreDir), by its key
// (StoreKey).
func StoreDir(fileID int64, stream Stream, storeKey string) string {
	return fmt.Sprintf("%d/chunks-%s/%s", fileID, stream.Name(), storeKey)
}

// namedStore is what a store's directory (StoreDir) names: its film, its stream and its key.
type namedStore struct {
	fileID int64
	stream Stream
	key    string
}

// storeOf is the store a store's directory names, and whether it names one.
func storeOf(dir string) (namedStore, bool) {
	parts := strings.Split(dir, "/")
	if len(parts) != 3 {
		return namedStore{}, false
	}
	streamName, isStreamDir := strings.CutPrefix(parts[1], "chunks-")
	stream, isStream := StreamNamed(streamName)
	fileID := fileOfStore(dir)
	if !isStreamDir || !isStream || fileID == 0 || parts[2] == "" {
		return namedStore{}, false
	}
	return namedStore{fileID: fileID, stream: stream, key: parts[2]}, true
}

// StoreKey names a stream's store of a film: its grid's id, then the key of the facts of the film's
// probe the stream is made from (library.PictureChunksFactsKey, library.SoundChunksFactsKey), so a
// film whose grid changes, or whose facts a stream is made from change when its file is read again,
// has that stream's chunks made into a new store, and the old store's are never served again
// (D392 §3). It holds the stream's recipe too (D536), at the version the raises want of the file's
// facts, a sound's of its track's (raises.Wanted, D649 §2), so a store an earlier recipe made is never
// served or continued as this one's, and a raise makes again only the stores of the files it
// concerns; a quality's, its encode's (encodeRecipe) besides.
func StoreKey(gridID string, probe nodeproto.Probe, stream Stream) string {
	return storeKeyWith(raises.Set{}, gridID, probe, stream)
}

// storeKeyWith is StoreKey, the recipe's version read from the raises set.
func storeKeyWith(set raises.Set, gridID string, probe nodeproto.Probe, stream Stream) string {
	return storeKeyAt(gridID, probe, stream, wantedRecipe(set, probe, stream))
}

// wantedRecipe is the version of a stream's recipe the raises want of the file of probe: by its
// facts (raises.FactsOf), a sound's by its track's too (raises.FactsOfSound); the newest where they
// cannot be read.
func wantedRecipe(set raises.Set, probe nodeproto.Probe, stream Stream) int {
	kind := raises.PictureRecipe
	switch stream.Kind {
	case nodeproto.StreamQuality:
		kind = raises.QualityRecipe
	case nodeproto.StreamSound:
		kind = raises.SoundRecipe
	case nodeproto.StreamSoundCopied:
		kind = raises.SoundCopiedRecipe
	case nodeproto.StreamPicture:
	}
	facts, err := raises.FactsOf(probe)
	if stream.Kind.IsSound() {
		facts, err = nil, errNoTrack
		if tracks := decide.AudioStreams(probe); stream.AudioTrackIndex >= 0 &&
			stream.AudioTrackIndex < len(tracks) {
			facts, err = raises.FactsOfSound(probe, tracks[stream.AudioTrackIndex].StreamIndex)
		}
	}
	if err != nil {
		return set.Newest(kind)
	}
	return set.Wanted(kind, facts)
}

// errNoTrack is a sound's store asked of a file with no such track.
var errNoTrack = errors.New("the file has no such sound track")

// storeKeyAt is StoreKey with the stream's recipe at version recipe. Its first version adds nothing
// to the key, so the stores made before recipes were counted are kept (D536); a later one is hashed
// with the facts into a key of the same length.
func storeKeyAt(gridID string, probe nodeproto.Probe, stream Stream, recipe int) string {
	facts := library.PictureChunksFactsKey(probe)
	switch {
	case stream.Kind.IsSound():
		facts = library.SoundChunksFactsKey(probe, stream.AudioTrackIndex)
	case stream.Kind == nodeproto.StreamQuality:
		return gridID + hashed(facts+";encode="+encodeRecipe+library.RecipeKey(recipe))
	}
	if recipeKey := library.RecipeKey(recipe); recipeKey != "" {
		return gridID + hashed(facts+recipeKey)
	}
	return gridID + facts
}

// hashed is the first gridIDHexLength hex characters of the SHA-256 of written: a key's part.
func hashed(written string) string {
	hash := sha256.Sum256([]byte(written))
	return hex.EncodeToString(hash[:])[:gridIDHexLength]
}

// encodeRecipe names how the node encodes a quality where a change to it changes what a store's runs
// write, so a store made by one recipe is never continued by another: every run writes its store's
// init, and an init at another timescale would mistime the chunks made before it (D392 §3).
// "sourceTimeBase": each encode keeps its source's time base, its MP4 track counting in the copied
// picture's timescale, not 1/its frame rate (internal/node/chunks, encodeTimeBase); every quality's
// store made before it is made again, once, at its next play. It is nodeproto.QualityRecipe's first
// version, and stays as it is: a change to how a quality is encoded raises that (D536).
const encodeRecipe = "sourceTimeBase"

// storeKey is the key of a stream's store of the film as it is cut (StoreKey).
func (film cutFilm) storeKey(stream Stream) string {
	return storeKeyWith(film.raises, film.grid.ID(), film.probe, stream)
}

// storeDir is the directory of a stream's store of the film as it is cut.
func (film cutFilm) storeDir(stream Stream) string {
	return StoreDir(film.file.ID, stream, film.storeKey(stream))
}

// The names of a store's files: its init, and each chunk's, five digits or more.
const initName = "init.mp4"

// chunkName is the name of chunk n's file in its store: 00007.m4s.
func chunkName(n int) string { return fmt.Sprintf("%05d.m4s", n) }

// storeFileNamePattern is the shape of a store's file a player may ask for: its init or a chunk.
var storeFileNamePattern = regexp.MustCompile(`^(?:init\.mp4|(\d{5,9})\.m4s)$`)
