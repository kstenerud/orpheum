// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// wireShapeByVersion is the shape of the protocol's messages at each version the core and node have
// spoken: a hash of every field of every message, at any depth, with its type and wire tag. A version
// is added here with each raise of ProtocolVersion, and never changed after.
var wireShapeByVersion = map[int]string{
	4:  "f3ad787eff46694996512e112edea5efbffbd5af6f568ca8b301a856ec5b4ffd",
	5:  "6db76ce5e79b3e0198f65281b6384627bfde1c59772dd3306749907130fd07b4",
	6:  "01f8607683c4c01ccda9f92659d65429e79b898e321847dcbaa353fd5ddfba12",
	7:  "e45e4d83b8896df59a1e8d76782b1fd047513641876688e9a2fe14e44c0e0a1f",
	8:  "45d351f69b783bd84c637d2cd83a55d231d2ef3f1f430b5188c6546e7ec710c4",
	9:  "d39d0c7c40958ec5b027fe17884514971ad2d8bc71de79ed4bc76cd1188100d5",
	10: "2f3cd200ae0779b316951054166c285a70bcf19390d59b2f5de523f39b548f70",
	11: "0ea1056ab237bcc19e294458af0fbb9eead973f7aabbb580abfc6f5da703470d",
	12: "25647d5faba4f24b0c1beeab4ee49f9087895d6f5192418ea1fd9968bacc5b0d",
	// 13 adds the reprioritize command, which a node of 12 would refuse; the fields are unchanged.
	13: "25647d5faba4f24b0c1beeab4ee49f9087895d6f5192418ea1fd9968bacc5b0d",
	// 14 adds the list and examine commands, their results and the listed record (D240 §2, §4).
	14: "2a89ff73d174a3e775f283925b9c5d8873e5bdf29c6e3c4c43537468564ca5b0",
	// 15 drops the scan command and the scan's records from the report, which carries the status alone,
	// and the status's activity (D240 §2).
	15: "31e1c26d35d69851f52a022f653d214c2e2e6d51cbb97af4254d424430c6ce1c",
	// 16 posts the status on its own (PathStatus), and the report stream, its records and the hello
	// reply's report sequence are gone (the jobs rebuild's 4e.4).
	16: "47fd403d76a5339300ab5ee965b6d80a4f01e7be57d651caba02532794805719",
	// 17 adds a stall's condition and whether its process was left running, and the status's stuck
	// processes (D233 §5, §10).
	17: "fe3a6d405ae55bec7709edec6df30a7b3e0f5c1a04e89a034049bb677b03e82a",
	// 18 adds how long each held attempt has not moved, and a listing's and an examining's stall
	// (D233 §5, §10).
	18: "c53b7595df6102deff942ada4eb498b1b3fb7eb995e1556731f69a7b4dada729",
	// 19 adds where the node's byte socket is to its hello (D242 §7).
	19: "821d42fb4c9c3edb01da3df1ac6eb2d61ee05a4a4a45b6d100addb3b3feba80c",
	// 20 adds, to a stall waiting on the disk, the file the run was blocked on (D244 §6).
	20: "7ef9e0f76c3122e4e8bdeb3c4ce62a5be3f9d80d632f756a0a56e5b73910df73",
	// 21 names a listed entry's filesystem device number for what it is (the pre-M4 audit).
	21: "a9b483b035696bb1912c31aebc850e6012cb9f5edfa9529972c014c264dd1fbb",
	// 22 tells a measurement the film's length, so its watchdog allows decoding a long film's sound.
	22: "be406c8890f5721b73757d3aa6cc346f54f36bc69bdefc6168d9eb2f61964f83",
	// 23 replaces the loudness measurement with a read-through, which measures the loudness and reads
	// the picture's timeline, its keyframes and its bytes in each second, from one read (D247 §10).
	23: "b81a47ac1d4856a018cdffb9ba6ba28a4fdaa850508d46dbea3e15620bd1462a",
	24: "baaf26c7c78792f6a4cdedeeb6631cad0f13a1ecabedaf18461ceb5613e162e3",
	25: "a0a19e06ed2b10f3d482fec058ed12947fc52bc04715cc2400020bbcc68ca410",
	26: "618c75d2060446306e9d2f35978547360de7593cf7734f8f0cfba88a0f986366",
	27: "da2013ff5f23f714b20736e23777b8bc2b789e3081c303b1f8dabf696d258b93",
	28: "6bdbf1b3f005722262d083b7f09eb588726d77d8bb5d84f956c3ae27cc338a74",
	29: "f66a79df079cd7e04cdbacee5f2969d3b6402bac42928c3130732c3c9f4f5ce3",
	// 30 renames the encoding prepare profile to "h264" (retired-names.md): the shape is the same, the
	// value is not, and a node of 29 refuses it (D270 §2).
	30: "f66a79df079cd7e04cdbacee5f2969d3b6402bac42928c3130732c3c9f4f5ce3",
	// 31 adds the watcher's notice of a change (PathChanged) and each root's watch in the status
	// (D272 §9); the notice joins the hashed messages from here.
	31: "030d5c2639c2f1ea6e9ad4e81141f5a33f12c52587ea0661578a90c54a4f7d29",
	// 32 adds each listed and observed file's inode, and an observed file's device, which tell a
	// file moved on its disk (D304 §5).
	32: "6193ac0e641a4dbaefbf2f1d37a06e958fdf23d2415aafa5b0303ca151862e4c",
	33: "8a094d78ee941cd24b40719b1ab30d899d9465b61ec6524b43094e1ddd77e03e",
	// 34 adds the core's Tuning of the node, in the hello reply and each poll's answer: first how often
	// the node posts its status, in place of its own config (the constants sweep, 2026-10-21).
	34: "97484e9114c9f3556ae2bc64055042b31149b03b622ff057df198ed07b274a87",
	// 35 has a listing say its error limit, the core's scanRootErrorLimit, in place of the node's own
	// config (the constants sweep, 2026-10-21).
	35: "494b119bde4383d8dd578766fdcec651dc2759938fbb394eb745c1f0f0f9d36c",
	// 36 adds how often a prepare's progress is said to the Tuning (the constants sweep, 2026-10-21).
	36: "9370144c4db938cbce07c6c4d2976ccd9ad033ad1deec4c4e038488f677ee268",
	37: "727f6701763679738cf8331a8cda1b2959374d01bf3e570946c8e9d920e19348",
	38: "caf44b4145f192a52a5b4e20128850afdf39ae3df07df587ec5cf0353163cd36",
	// 39 adds whether a status's disk is not answering (the dead-share tests, 2026-10-21).
	39: "eea95fc59020a791583ec1fe5af5d18a9bb257651e30bcf0d2e558961e883ae6",
	// 40 adds a root's disk's device and whether it is a mount point (the dead-share tests, 2026-10-21).
	40: "7866b0da4ab3bbaf08275dc1e008da4f4b58bc843d3324212885654f8322f333",
	// 41 adds the probe of a root on the byte socket, PlaceProbe (D327).
	41: "1514f7e736a75243c304c27e9370072da046d898c94ce7c11dbbee4ffa4fc29d",
	// 42 probes any place, a root or a disk inside one, PlaceProbe naming its Path (D328 §6).
	42: "c0d627168692620ce61b4247709be8bc076034e0259bc812fbdc17dba2143994",
	// 43 says in the hello whether the node's FFmpeg reads films through it (Hardware, D330).
	43: "0613182317b5b4bd95c62024b19b1ee4f36ce08491d6d1d173b92813b464a979",
	44: "b21c5b100bbb082b3ce7496eb22f03e2bb09b8e4bab2b06f024956f1a710fe0e",
	// 45 extracts a video's text tracks together: the command names them all, and the answer carries
	// each one's text or failure (D340).
	45: "281baf20e25334ac786b9fdf670f975728f014b6575523f15665987b442beca4",
	// 46 adds a probed file's recorded time, RecordedAtMs, an other video's date (D349 §4).
	46: "62b38ced485d4bf7b82d89f02e9eae5cb1b1424e1fc3a47c19c3189a626d2c84",
	// 47 says a disc image's probe is of its main title (ProbeFormat.Disc), and a disc's folder is
	// skipped as disc_folder_not_supported_yet, an image being read (D350).
	47: "fef4610c120047fd82fb706c6cdf70d01b3ccfa72930f2260cfa09ff901050bf",
	// 48 adds the folders in a folder on the byte socket, FolderListing, and names a library folder
	// inside a root as a command's root (D359): a node of 47 would refuse it.
	48: "8b869c817d2f83afa184b486739a0b5d4efa856693582e0bead30daf2ec22981",
	// 49 names the library folders the node watches in the hello's reply and each poll's answer,
	// WatchFolders, and a folder's watch in the status is its own, not its configured root's (D359's
	// amendment of 2026-10-27).
	49: "a64273941d3a9cbf33f8df156926b57359a3bcc8c640dba23d808f34e28e9f70",
	// 50 has an artwork command name a video to take a frame still from, its picture stream and
	// where, and its answer say the video has no frame that is not black (D362): a node of 49 would
	// read no image.
	50: "1d260c54ce86fb96af1f06e595f53bb362aba9c8104f367c7fb69c6536c57c33",
	// 51 has a copied picture's run of an MPEG-TS film seek before its first keyframe and say so,
	// IsPictureSeekBeforeKeyframe: a node of 50 would refuse the seek.
	51: "d78a38096c2d2735143fe24c8481d3c7cb927b198226f7663b02404b8b53d0d7",
	// 52 adds the hash_whole command and its answer, a file's every byte hashed: D116's whole-file
	// pass, run for a candidate copy alone (D363 §2). A node of 51 would refuse it.
	52: "815a96b4107015bd0d07faa379797253ecc4f36a6159835564917143b3b3d5f6",
	// 53 adds a run of a sound copied as it is, the stream kind soundCopied (D368 §1), which a node of
	// 52 would refuse; the fields are unchanged.
	53: "815a96b4107015bd0d07faa379797253ecc4f36a6159835564917143b3b3d5f6",
	// 54 has a sound run of a track interleaved in super-blocks, RealMedia's cook among them, say so,
	// IsSoundInterleaved: a node of 53 would seek it as any sound and lose the super-block it landed in.
	54: "21f884879f1076300f6d154b67d2f4d87ad53ba855386b799e7338ed68d96c38",
	// 55 marks a picture whose B-frames carry no display times, ProbeVideo.NeedsRetiming, and has a run
	// of it say so, NeedsPictureRetiming: a node of 54 would copy it unretimed, and a browser would drop
	// its reordered frames (design/plans/audio-switch-and-retiming-2026-11-01.md, Part 2).
	55: "3c518f934671b8ffbae2ae078965117b3314fca2bde68b2b991aad0cc41e76bc",
	// 56 has an examining check a full rescan's videos' stores of chunks against their records,
	// ExamineFile.ChecksChunksOf, and say what it dropped in a chunks_checked record (D392 §4): a node of
	// 55 would check nothing.
	56: "c1a5e0605233776b201e412e2bc62b187d35f4b7083fc3d960dc6172fdea52a8",
	// 57 has a node's status say what it has used of its machine, Status.SelfUse: a core of 56 would
	// keep none of it.
	57: "3d27efe5e86a7261dd10ce314810794bab79e1bb73c6746c88f228e223e1304a",
	// 58 renames a sound's lead-in MakeChunks.LeadInMs and gives a copied picture's run one too: a node
	// of 57 would read neither, starting a sound with no lead-in and a picture at its first keyframe.
	58: "dd453ea27a54757ab75591462b3cac99f25a045aafa6ac87140584c703d4e945",
	// 59 adds the make-system-videos command and its result, and the hello's system folder (D435 §4): a
	// node of 58 would refuse the command and make no folder.
	59: "f43ac68fa5d5f37a923adf5e01654a3ecdf97fc5da8f6431b05af5c69e5027f3",
	// 60 adds the locked node's report and its reply, the hello's word that the node runs unconfined by
	// an admin's leave, and the leave in the hello's reply and each poll's answer (D450 §1): a node of
	// 59 would not stop when the leave is withdrawn. The shape counts the locked report from 60 on.
	60: "ee59c7a94510cedd2a4f6b3d33b2a733518f07dc71fa76476c8b7b05e6f941b1",
	// 61 drops the leave from the hello's reply and each poll's answer, as an admin no longer withdraws
	// it (D450 §1, amended): a node of 60 would read no leave and stop.
	61: "8d4aa604c792c11d073f5234e99b37eb716ce36a6540e05eb552a61eb00d4583",
	// 62 adds the hello's speed of the chosen encoder on the lowest quality (D457): a core of 61 would
	// not know a node too slow to convert. 62 also says every value in camelCase, as its keys are (the
	// owner, 2026-11-09): the commands, records, skip rules, error codes, stall causes, a slot, a share's
	// wait and a refused sound; a core of 61 would read none of them.
	62: "691c0f5dc2df05870ba16badbd323dea0f96cb7cc855decf46920e827bba7d58",
	// 63 has MakeChunks say a run is led in (IsLedIn), as a lead-in from chunk 0 at the film's start is
	// at zero, which alone is none: a node of 62 would read no lead-in from a core of 63's run from
	// chunk 1 and refuse its picture's seek, as before.
	63: "aa6bf35d50f91a42b3ca12d2b5c0b390e58ba29db575155381bc8963cb3f720b",
	// 64 drops MakeChunks' PictureSeekMs and IsPictureSeekBeforeKeyframe, as a copied picture's node
	// seeks a little before its run's keyframe in any container (D500 §1): a node of 63 would refuse
	// every copied picture's run of a core of 64 for its seek.
	64: "f1bf2fe6e86d8823afc8621eb750f1517b9d5d89b7b5070f16999e703fd37270",
	// 65 adds the node's recent log on the byte socket, RecentLog, for a problem report (D524 §3): a
	// node of 64 would answer it 404. The shape counts the recent log from 65 on.
	65: "786641cba8d769bda9c92e507a8f42e96ebac11ccbb73e55d167009a7945add5",
	// 66 adds the tuning's LogLevel, the core's logLevel setting each node's log follows (D525 §1):
	// a node of 65 would ignore it and keep its file's level.
	66: "96d225ce8271db66cbcab907e017c04a4b9cbe7179880bca2d98ed624c83f845",
	// 67 adds the findRepeats command and its answer, a season's sound fingerprinted and compared
	// (D101, D115): a node of 66 would refuse it.
	67: "d6fc81a5fd4d2eef169067297253604b1287a8876391e316b679ec13491e966b",
	// 68 adds a sound track's FirstPacketStretchMs to the probe and SoundFirstPacketStretchMs to
	// makeChunks, a sound read that much later in the file (D534 §1): a node of 67 would drop both and
	// make the sound starting the stretch late.
	68: "916e26ed5a5e162b1939d2922b751ea82313dbf4f15e527c292c17155f3047c8",
	// 69 adds the version of the probe that read a file, Probe.Version, and counts ProbeVersion in the
	// shape, so a node probing at another version is refused (D535 §1, §2): a core of 69 would read a
	// node of 68's probes as older and ask them read again for ever.
	69: "d2fb9767f5dc5fb88b22c2a4d06da84d8475102d8f0b813c840c1b7ad692207d",
	// 70 counts the recipe of each thing the node makes in the shape, so a node making at another
	// recipe is refused (D536): a core of 70 would key what a node of 69 made as its own recipe's.
	70: "3b74f65e5aa02d31c56e80ed8ff20ca91b78ae4d726fc2dca7f745d1b55fae34",
	// 71 adds a folder listing's counts of its folders' videos, FolderListing.VideoCounts (D539 §7): a
	// core of 70 would refuse a node of 71's listing for a field it does not know.
	71: "865577522c6815aca752daa26d6ad72bd865ea3d9ae9825fa65fd76ec55de6ce",
	// 72 adds the byte socket's frame route, PathBytesFrame, a key frame for a cast's remote (D545):
	// a node of 71 would answer it 404. No message changed, so the shape is 71's.
	72: "865577522c6815aca752daa26d6ad72bd865ea3d9ae9825fa65fd76ec55de6ce",
	// 73 raises QualityRecipe to 2, an encode's times starting at its first picture (file 1282): a
	// node of 72 would make a quality's chunks the old way under the new recipe's key.
	73: "e45a1cba4d5da27272e5a401139db2165f8153e3840f06f67ab97ff34b3bfd20",
	// 74 adds the trickplay command, its result, its sheet and TrickplayRecipe (trickplay.md §3): a
	// node of 73 would refuse the command, and a core of 73 would 404 the sheets.
	74: "2bc5bbdeea2dbbe004f468887f9f24d9e6b7d3abcfa2d2f2f270dfe93227023d",
	// 75 raises QualityRecipe to 3, a VAAPI node's quality decoded and scaled on the GPU: a node of
	// 74 would make a quality's chunks the old way under the new recipe's key.
	75: "b7d14e08be41754e40269ab90a22a45eaa205a64c148bd7eb5a534bb144fe7c8",
	// 76 adds a trickplay sheet's picture height, read by the node from its WebP (trickplay.md §5): a
	// core of 76 refuses a node of 75's sheets as of no height.
	76: "54d7cb919927aea3ab9b917c012edab3ce9c8f901fa4849a3e59b73ddaa82fd8",
	// 77 adds the node's start-up speed trials to its status, Status.SpeedTrials
	// (start-quality-by-node-speed.md §1): a core of 76 would refuse a node of 77's status for a field
	// it does not know.
	77: "3875362c0e505b90c90daf0280107980bb11cdcf00d33cc13445887d210fbbac",
	// 78 drops the byte socket's frame route, PathBytesFrame, the key frame a cast's remote showed
	// (D571 §3): a core of 77 would ask a node of 78 for it and be answered 404. No message changed,
	// so the shape is 77's.
	78: "3875362c0e505b90c90daf0280107980bb11cdcf00d33cc13445887d210fbbac",
	// 79 adds a run of a quality's figures to its report, MakeChunksReport's SpeedPercent, FilmMadeMs,
	// DecodedOn and WasBesideAnotherRun (start-quality-by-node-speed.md §3): a core of 78 would refuse
	// a node of 79's result for fields it does not know.
	79: "082d3c6efa4dfd73b62e7b0650860098827d8d6b3d23d4f25ff0fd32e0892c9c",
	// 80 measures a run of a quality's figures over its speed window, its first SpeedWindowFilmMs of
	// film, and not its whole time (D572): a core of 80 would read a node of 79's whole-run figures,
	// and a beside judged over the whole run, as the window's. No field changed, so the shape is 79's.
	80: "082d3c6efa4dfd73b62e7b0650860098827d8d6b3d23d4f25ff0fd32e0892c9c",
	// 81 adds a run of a quality's figures to the progress of the chunk that closed its speed window,
	// Progress's SpeedWindow, so a run cancelled after keeps its reading (D573); the report's figures
	// move into the same SpeedWindow, embedded, their names on the wire unchanged. A core of 80 would
	// refuse a node of 81's progress for the field it does not know.
	81: "1d785cd51a36d06e30023519db78c6dd19affd292d1afb7eb4833709d892891a",
	// 82 raises the sound's recipe to 2, a sound padded with silence to its run's end (D577): a core of
	// 82 would keep a node of 81's sound, a film's last chunks missing, in a store named for recipe 2.
	82: "d186e95a6d5fb306d7c8ac5baa2f540f7fae3476bcf07194cd7fbeb2f83d2061",
	// 83 adds where each track's data ends to the probe, and raises it to 2, the film's length from
	// those ends, and the picture's and the quality's recipes, their last picture held to their run's
	// end (D578): a core of 83 would keep a node of 82's picture, its last chunk short, in a store
	// named for the new recipe.
	83: "f7f42a72488e7b9011d5a5b65630ea7798eb63f86f0a79cb034ce6a47c1aae34",
	// 84 adds each picture's sample aspect ratio to the probe, and raises it to 3 (D579): a core of 84
	// would ask a node of 83 to read again a file it would read without the ratio.
	84: "a75d801501a43066be278239fe663b0267b691473a2f2f9ff3294f5d5bede123",
	// 85 adds the attempts whose room a command's takes, and the hold-back (D582 §3, §4): a core of 85
	// no longer stops the work in the way, and a node of 84, told neither, would run it on beside
	// the playback it is held back for.
	85: "7013011f437379582c3ffda95eb183429667db73909b3c695c1486c013570a18",
	// 86 adds a sound's range to its run's recipe, light compression or night mode (D336 §2, §5): a
	// node of 85 would make a narrowed sound at its full range, in the narrowed sound's store.
	86: "b5e66af76b528ba3188cedc0dec07ee13a09616e389d667d4c9b67ac280e6952",
	// 87 adds the card an admin named for a node's VAAPI encodes, sent in the hello's reply and each
	// poll's answer, and the card each VAAPI trial ran on and the node chose (D599): a node of 86
	// would encode on its first card whatever the admin named.
	87: "34c87eedc7163d278e1a5ce2d06d0520813d93048b5d01979e3ec683483f8dbe",
	// 88 adds the node's lines from before it last started to its recent log, and the file's id to
	// the file asked for (proposals-2026-12-02 E4): a node of 87 sends no earlier lines and names no
	// file id in its refusals.
	88: "ed95cdbf9ca2d52a9450069a9b3b60515cc6c2c4436912b779c20e8afb8ce32d",
	// 89 adds the core's ids of the node's folders to the hello's reply and each poll's answer
	// (proposals-2026-12-02 E1): a node of 88 names its folders by path in its lines.
	89: "6080ad0e017e7165459561a636b23c4bd9affdc493cfda6f2366a4f7c0007d42",
	// 90 adds how far a running attempt is to its progress, and the sheets a run of trickplay is
	// measured by to its command (node-work-design-2026-12-07 phase 6): a node of 89 says no fraction.
	// A frame still now takes a reader of its video's disk on both sides (D7): the shape is the same.
	// A read-through says how far it is by the fraction alone, its readThroughMs gone, and a run of
	// chunks says it beside its chunks made (phase 7); 90 was not released before it. A listing and an
	// examining name the scan they are of, and an examining its batch, which their results echo
	// (node-work-design-2026-12-07 D3), still before 90 was released: a node of 89 echoes no scan, and
	// a listing that outlives its attempt is lost, as it was. A video's subtitle extraction carries
	// the video's length, over which it says how far it is (§3.6), still before 90 was released: a core
	// of 89 sends none, and the extraction says no fraction. A probe reads a picture's field order
	// (ProbeVersion 4), and a run of a quality, of trickplay and a frame still say whether the picture
	// is coded as interlaced fields, for the node to deinterlace it (D645), still before 90 was
	// released: a node of 89 sends no field order and deinterlaces nothing.
	90: "1be8438b0d2cdfc796d78bcc0c665a9688b163a3559a2933937d198909ff2f16",
	// 91 raises QualityRecipe to 5, every quality's store made anew once, as a node whose encoder
	// changes, Quick Sync to VAAPI (D663 §1), would continue its old encoder's stores: a node of 90, still
	// on Quick Sync, would make the new stores, which a node of 91 on VAAPI would then continue.
	91: "98e4ba3c4a98231dc021a8e68696ff7cabb35909bd2ec92dd858544d353e0117",
	// 92 adds the refusal code busy, a run of chunks the card refused an encode session (D667): the shape
	// is 91's, but a core of 91 would take it as any refusal, retried on its back-off at the cost of an
	// attempt, and a node of 91 says such a run failed, which a core of 92 counts toward giving its
	// chunk up.
	92: "98e4ba3c4a98231dc021a8e68696ff7cabb35909bd2ec92dd858544d353e0117",
	// 93 adds the changedWhileListed record, a directory that changed while a listing read it, under
	// which the core removes nothing in that scan (D669 §3): a node of 92 names none.
	93: "cd5cbeb7c7f0e242abfc9f63ccb9c52e1e578fb319d2b7ae9e672c2c45a84d42",
	// 94 raises ProbeVersion to 5, a picture its stream says is progressive read as interlaced where a
	// picture sampled along the film is coded so (the 12-13 batch's item 3): the messages' shape is
	// 93's, but a node of 93 would read every file the same again.
	94: "f3feb2b0376c2dabd8e930ffc72cb2dc846cb7872d4e07db3e6b85809075e94a",
	// 95 adds the sampleFields command and its fieldsSampled answer, a picture sampled for fields at
	// the place a play that copies it dropped its frames (D676): a node of 94 knows no such command.
	95: "b8f121139ad89639467f7bf98a3b5a8314c23f4eb0c7a34b01ed3b3b4229115b",
	// 96: the field sample looks at a picture's pixels along the film when asked (D721): a node of 95
	// would sample at the start alone.
	96: "4f1302b1d47ff901389148dda8fa39f706d57b9a84ec1bc54550fa545d07a742",
	// 97: a run of chunks names the playback whose ask queued it, for the node's line of each chunk
	// (D761 §4): a node of 96 would drop it.
	97: "42e91d43ffa5778e826da0028e403964bbebe4c32dffee8ba5d13349dc92bba9",
	// 98: an instant held as a number is named …AtMs, and a place in the film …PositionMs (D783); a
	// chunk's sound range is its soundRangeMode (D784 §4); a stuck reading's time is when the node
	// gave up on it, or got stuck, not a bare since (D784); a log line's time is loggedAtMs and a
	// probe's bit rates bitRateKbps (D784 §6): a node of 97 would read none of them.
	98: "83ac719b54d3a346e1d75233bf3f25b44ff92b295d5fbaa8da04128e6f69d31c",
	// 99: an artwork answer says an image was skipped, an SVG the node does not take, which the core
	// logs and reports to no one (the owner, 2026-12-25): a node of 98 would answer it refused.
	99: "aad28223249e6af665ee94b28d88e2a277dde6de9b1d9e686cbb918504b94a31",
	// 100: a probe says the shape it is spelled at, shapeVersion (D868 §1): a node of 99 would send
	// none, and a core of 99 would refuse it.
	100: "28eb0054adbb2afdd04bf3a31e849fb78f893987066c6eccc56364d287b1f623",
	// 101: an observed file carries ffprobe's output, probeOutput, and a readProbe command reads a probe
	// again from it, answered by probeRead (D868 §2): a node of 100 would send no output and refuse the
	// command.
	101: "60f68ef9fc9d6b3125b6d18418925447f9b246bd7a34d7257e971c39f2fb4e10",
	// 102: a folder listing names the folder's files when asked, includesFiles, counts its own videos
	// and what it left out, and says a folder not allowed, failureKind; a hello names the roots the
	// node could not open, unopenedRootPaths (file-picker.md §4): a node of 101 would list no files.
	// Before its release a listing also names what the node's user may not use, notAllowedFolders and
	// notAllowedFiles, counts the files it did not list, unlistedFileCount, and tells of a volume at
	// the folder, volume; and its request names kinds of file and extensions (D884 §5–§7).
	102: "cf2e518569890d558875e3a5c86266a0687706b3d1bab55dfc0734e53f56526d",
	// 103: the byte socket answers the folder search a page at a time, FolderNamesPage (file-picker.md
	// §6): a node of 102 answers the search's page 404. Before its release a poll's answer also
	// names its configuration's generation, configGeneration, and leaves out a configuration the node
	// holds (D891 §2): a node or core without it sends or takes the configuration whole, as before.
	// Before its release too, a hello and a locked report carry a pairing code, pairingCode, and their
	// replies the secret it was traded for, secret (D894 §1). And a command carries the core's seal of
	// its work for the node, workSeal, which its result echoes: a node without it is refused every
	// result (the API integrity audit of 2026-12-31, H1). And PictureRecipe 3 and QualityRecipe 6 hold
	// the picture before a hole in it over the hole (D904): a node without them refuses such a chunk.
	103: "d8e451a14967952e07cec46c634142493d857ae5f2419dcbc5d7958496940736",
}

// TestProtocolVersion_IsRaisedWithAnyChangeToTheWire holds that the messages' shape is the one this
// ProtocolVersion was raised for (D233 §9): a field added, removed, retyped or renamed on the wire
// without raising it, or a raise without its shape recorded, fails.
func TestProtocolVersion_IsRaisedWithAnyChangeToTheWire(t *testing.T) {
	t.Parallel()
	got := wireShape()
	if want, recorded := wireShapeByVersion[ProtocolVersion]; !recorded || want != got {
		t.Errorf("the wire's shape is %s; protocol %d records %q. Changing the wire raises ProtocolVersion, "+
			"and the new version's shape is recorded in wireShapeByVersion", got, ProtocolVersion, want)
	}
}

// wireShape is a hash of every field of every message, at any depth.
func wireShape() string {
	seen := map[reflect.Type]bool{}
	var fields []string
	for _, message := range []reflect.Type{
		reflect.TypeFor[Hello](), reflect.TypeFor[HelloReply](), reflect.TypeFor[Commands](),
		reflect.TypeFor[Result](), reflect.TypeFor[Progress](), reflect.TypeFor[Status](), reflect.TypeFor[Changed](),
		reflect.TypeFor[PlaceProbe](), reflect.TypeFor[FolderListing](),
		reflect.TypeFor[LockedReport](), reflect.TypeFor[LockedReply](), reflect.TypeFor[RecentLog](),
		reflect.TypeFor[TrickplaySheet](), reflect.TypeFor[FolderNamesPage](),
	} {
		fields = append(fields, fieldsOf(message, seen)...)
	}
	// The probe's version counts as the wire's: a node probing at another version than its core is
	// refused at hello, so the core never asks it to read again what it would read the same (D535 §2).
	fields = append(fields, fmt.Sprintf("ProbeVersion %d", ProbeVersion))
	// So does each recipe of what the node makes: a node making at another recipe than its core is
	// refused at hello, so what it made is never kept under the other recipe's key (D536).
	fields = append(fields, fmt.Sprintf("PictureRecipe %d", PictureRecipe),
		fmt.Sprintf("QualityRecipe %d", QualityRecipe), fmt.Sprintf("SoundRecipe %d", SoundRecipe),
		fmt.Sprintf("SoundCopiedRecipe %d", SoundCopiedRecipe), fmt.Sprintf("LoudnessRecipe %d", LoudnessRecipe),
		fmt.Sprintf("FrameStillRecipe %d", FrameStillRecipe), fmt.Sprintf("TrickplayRecipe %d", TrickplayRecipe))
	slices.Sort(fields)
	sum := sha256.Sum256([]byte(strings.Join(fields, "\n")))
	return hex.EncodeToString(sum[:])
}

func fieldsOf(typ reflect.Type, seen map[reflect.Type]bool) []string {
	for typ.Kind() == reflect.Pointer || typ.Kind() == reflect.Slice || typ.Kind() == reflect.Array ||
		typ.Kind() == reflect.Map {
		typ = typ.Elem()
	}
	if typ.Kind() != reflect.Struct || seen[typ] {
		return nil
	}
	seen[typ] = true
	var fields []string
	for field := range typ.Fields() {
		fields = append(fields, fmt.Sprintf("%s.%s %s %q", typ.String(), field.Name, field.Type.String(),
			field.Tag.Get("json")))
		fields = append(fields, fieldsOf(field.Type, seen)...)
	}
	return fields
}

// routesByVersion is every route of the node channel and the byte socket, at each version since 72,
// the first recorded. A route added, moved or dropped is misread by a node or core of another build as
// surely as a changed field is (a node of 71 answers 72's frame route 404), so it raises
// ProtocolVersion too (D233 §9). A version is added here with each raise, and never changed after.
var routesByVersion = map[int][]string{
	// 72 adds the byte socket's frame route, a key frame for a cast's remote (D545).
	72: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesFrame /bytes/v1/frame", "PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status",
	},
	// 73 raises QualityRecipe; the routes are 72's.
	73: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesFrame /bytes/v1/frame", "PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status",
	},
	// 74 adds the sheet route, PathTrickplaySheet, each finished sheet of a run of the trickplay
	// command (trickplay.md §3).
	74: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesFrame /bytes/v1/frame", "PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 75 raises QualityRecipe; the routes are 74's.
	75: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesFrame /bytes/v1/frame", "PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 76 adds a sheet's picture height; the routes are 74's.
	76: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesFrame /bytes/v1/frame", "PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 77 adds a field to the status; the routes are 76's.
	77: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesFrame /bytes/v1/frame", "PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 78 drops the frame route, PathBytesFrame: a cast's remote shows the scrub-bar picture (D571 §3).
	78: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 79 changes no route: a run's report carries its figures (start-quality-by-node-speed.md §3).
	79: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 80 changes no route: a run's figures are its speed window's (D572).
	80: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 81 changes no route: a run's progress carries its window's figures (D573).
	81: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 82 changes no route: a sound is made at recipe 2 (D577).
	82: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 83 changes no route: the probe says where each track ends (D578).
	83: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 84 changes no route: the probe reads the sample aspect ratio of each picture (D579).
	84: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 85 changes no route: a command names the attempts whose room it takes, and a hold-back (D582).
	85: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 86 changes no route: a sound's run names its range (D336 §2, §5).
	86: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 87 changes no route: the hello's reply and each poll's answer name a card (D599).
	87: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 88 changes no route: the file route takes the query fileId, and the recent log's answer its
	// lines from before the node last started (proposals-2026-12-02 E4).
	88: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 89 changes no route: the hello's reply and each poll's answer name the node's folders by id
	// (proposals-2026-12-02 E1).
	89: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 90 changes no route: a progress says how far its attempt is, and a run of trickplay its sheets
	// (node-work-design-2026-12-07 phase 6).
	90: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 91 raises QualityRecipe to 5; the routes are 90's.
	91: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 92 adds the refusal code busy (D667); the routes are 91's.
	92: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 93 adds the changedWhileListed record (D669 §3); the routes are 92's.
	93: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 94 raises ProbeVersion to 5 (the 12-13 batch's item 3); the routes are 93's.
	94: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 95 adds the sampleFields command (D676); the routes are 94's.
	95: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 96 has sampleFields look at the pixels too (D721); the routes are 95's.
	96: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 97 adds MakeChunks' playbackId, the playback whose ask queued the run (D761 §4); the routes
	// are 96's.
	97: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 98 names the wire's instants …AtMs and its places in the film …PositionMs (D783); the routes
	// are 97's.
	98: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 99 adds an artwork answer's skipped, an SVG the node does not take; the routes are 98's.
	99: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 100: a probe says its shape (D868 §1); the routes are 99's.
	100: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 101: a probe's output is kept and read again (D868 §2); the routes are 100's.
	101: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 102: a folder listing names files and counts what it leaves out (file-picker.md §4); the routes
	// are 101's.
	102: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
	// 103: the byte socket answers the folder search's pages, folder-names (file-picker.md §6).
	103: {
		"PathBytesChunks /bytes/v1/chunks/", "PathBytesFile /bytes/v1/file",
		"PathBytesFolderNames /bytes/v1/folder-names", "PathBytesFolders /bytes/v1/folders",
		"PathBytesProbe /bytes/v1/probe",
		"PathBytesRecentLog /bytes/v1/recent-log", "PathBytesResult /bytes/v1/result/",
		"PathChanged /node/v1/changed", "PathCommands /node/v1/commands", "PathHello /node/v1/hello",
		"PathLocked /node/v1/locked", "PathProgress /node/v1/progress", "PathResult /node/v1/result",
		"PathStatus /node/v1/status", "PathTrickplaySheet /node/v1/trickplay-sheet",
	},
}

// TestProtocolVersion_IsRaisedWithAnyChangeToTheRoutes holds that the package's routes, each exported
// Path constant of its source, are the ones this ProtocolVersion was raised for: a route added, moved
// or dropped without raising it, or a raise without its routes recorded, fails.
func TestProtocolVersion_IsRaisedWithAnyChangeToTheRoutes(t *testing.T) {
	t.Parallel()
	got := declaredRoutes(t)
	if want, recorded := routesByVersion[ProtocolVersion]; !recorded || !slices.Equal(want, got) {
		t.Errorf("the routes are %q; protocol %d records %q. Changing a route raises ProtocolVersion, "+
			"and the new version's routes are recorded in routesByVersion", got, ProtocolVersion, want)
	}
}

// declaredRoutes is each exported constant of the package's source named Path…, with its value,
// sorted: read from the source, so a route added in any file is counted without being listed here.
func declaredRoutes(t *testing.T) []string {
	t.Helper()
	entries, err := os.ReadDir(".")
	if err != nil {
		t.Fatal(err)
	}
	files := token.NewFileSet()
	var routes []string
	for _, entry := range entries {
		name := entry.Name()
		if !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(files, name, nil, parser.SkipObjectResolution)
		if err != nil {
			t.Fatal(err)
		}
		for _, declaration := range file.Decls {
			constants, isGeneral := declaration.(*ast.GenDecl)
			if !isGeneral || constants.Tok != token.CONST {
				continue
			}
			for _, spec := range constants.Specs {
				if values, isValues := spec.(*ast.ValueSpec); isValues {
					routes = append(routes, routesOf(t, values)...)
				}
			}
		}
	}
	slices.Sort(routes)
	return routes
}

func routesOf(t *testing.T, spec *ast.ValueSpec) []string {
	t.Helper()
	var routes []string
	for i, name := range spec.Names {
		if !name.IsExported() || !strings.HasPrefix(name.Name, "Path") {
			continue
		}
		literal, isLiteral := spec.Values[i].(*ast.BasicLit)
		if !isLiteral || literal.Kind != token.STRING {
			t.Fatalf("route %s is not a string literal, so its value cannot be read from the source", name.Name)
		}
		value, err := strconv.Unquote(literal.Value)
		if err != nil {
			t.Fatal(err)
		}
		routes = append(routes, name.Name+" "+value)
	}
	return routes
}

// TestProtocolVersion_IsTheNewestRecorded holds that no version recorded is newer than
// ProtocolVersion. A raise for what the wire's figures mean changes no field and no route (80,
// D572), so its records are the version before's, and the shape's and the routes' tests pass with
// the version taken back: this one fails.
func TestProtocolVersion_IsTheNewestRecorded(t *testing.T) {
	t.Parallel()
	for version := range wireShapeByVersion {
		if version > ProtocolVersion {
			t.Errorf("wireShapeByVersion records protocol %d, newer than ProtocolVersion %d", version, ProtocolVersion)
		}
	}
	for version := range routesByVersion {
		if version > ProtocolVersion {
			t.Errorf("routesByVersion records protocol %d, newer than ProtocolVersion %d", version, ProtocolVersion)
		}
	}
}
