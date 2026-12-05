// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"encoding/json"
	"errors"
	"path"
	"slices"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// The most a request for scans may name: paths, and bytes in each.
const (
	scanPathsMost     = 100
	scanPathBytesMost = 4096
)

// ScanPathsBody is a list of paths to scan, absolute as the calling tool sees them (D619). It is
// the API document's account of the plain body alone: takeScanPaths reads the body, and Sonarr's
// and Radarr's webhook bodies too, by its own rules (toldPaths).
type ScanPathsBody struct {
	Paths []string `doc:"The paths that changed: a folder, or a file, whose folder is scanned" json:"paths" maxItems:"100" minItems:"1"` //nolint:lll // one struct tag
}

// toldChange is a request for scans as the route reads it, every field optional: the plain body's
// paths, or a Sonarr or Radarr webhook's event with the paths it carries (their
// Notifications/Webhook/Webhook*.cs). What it does not name is ignored.
type toldChange struct {
	Paths        []string        `json:"paths"`
	EventType    string          `json:"eventType"`
	Series       *toldFolder     `json:"series"`
	Movie        *toldFolder     `json:"movie"`
	EpisodeFile  *toldFile       `json:"episodeFile"`
	EpisodeFiles []toldFile      `json:"episodeFiles"`
	MovieFile    *toldFile       `json:"movieFile"`
	DeletedFiles json.RawMessage `json:"deletedFiles"`
}

// toldFolder is a webhook's series (path) or movie (folderPath).
type toldFolder struct {
	Path       string `json:"path"`
	FolderPath string `json:"folderPath"`
}

// toldFile is a webhook's file, by its path.
type toldFile struct {
	Path string `json:"path"`
}

// errScanPathsRefused is a request for scans whose body cannot be read, or names too many paths or
// one too long.
var errScanPathsRefused = errors.New("the request names no paths it can be read for")

// toldPaths reads the paths a request for scans names (D619), leniently as another system's document
// (strictjson.Foreign, D458), each once: the plain body's, or those of a Sonarr or Radarr event
// (eventPaths). An event that changes no file names none, and is taken.
func toldPaths(body []byte) ([]string, error) {
	var told toldChange
	if err := strictjson.LastWins.Unmarshal(body, &told); err != nil {
		return nil, errors.Join(errScanPathsRefused, err)
	}
	paths := told.Paths
	if told.EventType != "" {
		paths = eventPaths(&told)
	}
	var kept []string
	for _, each := range paths {
		if each != "" && !slices.Contains(kept, each) {
			kept = append(kept, each)
		}
	}
	if len(kept) > scanPathsMost || slices.ContainsFunc(kept, func(each string) bool {
		return len(each) > scanPathBytesMost
	}) {
		return nil, errScanPathsRefused
	}
	return kept, nil
}

// deletedFiles are the files an import replaced: deletedFiles is their list in an import, and
// whether the files went in a series' or film's deletion, a boolean, which names none.
func (told *toldChange) deletedFiles() []toldFile {
	var files []toldFile
	if strictjson.LastWins.Unmarshal(told.DeletedFiles, &files) != nil {
		return nil
	}
	return files
}

// eventPaths are the paths a Sonarr or Radarr event changed: an import's files and those it
// replaced, a renamed series' or film's folder, a deleted file. A deleted series or film names the
// folder holding its own, which is gone: a scan of a folder that is not there falls back to its whole
// library folder. Every other event (Test, Grab, Health, ApplicationUpdate, an addition) names none.
func eventPaths(told *toldChange) []string {
	var paths []string
	switch told.EventType {
	case "Download":
		for _, file := range slices.Concat(oneFile(told.EpisodeFile), told.EpisodeFiles, oneFile(told.MovieFile),
			told.deletedFiles()) {
			paths = append(paths, file.Path)
		}
	case "Rename":
		paths = append(paths, folderOf(told.Series), folderOf(told.Movie))
	case "EpisodeFileDelete", "MovieFileDelete":
		for _, file := range slices.Concat(oneFile(told.EpisodeFile), oneFile(told.MovieFile)) {
			paths = append(paths, file.Path)
		}
	case "SeriesDelete", "MovieDelete":
		for _, folder := range []string{folderOf(told.Series), folderOf(told.Movie)} {
			if path.IsAbs(folder) {
				paths = append(paths, path.Dir(path.Clean(folder)))
			}
		}
	}
	return paths
}

// oneFile is file as a list: none when absent.
func oneFile(file *toldFile) []toldFile {
	if file == nil {
		return nil
	}
	return []toldFile{*file}
}

// folderOf is a series' or a film's folder: "" when absent.
func folderOf(folder *toldFolder) string {
	switch {
	case folder == nil:
		return ""
	case folder.Path != "":
		return folder.Path
	}
	return folder.FolderPath
}
