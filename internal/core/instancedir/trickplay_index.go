// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"regexp"
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/internal/platform/errs"
	"github.com/kstenerud/orpheum/internal/platform/readonly"
	"github.com/kstenerud/orpheum/pkg/atomics"
)

// trickplayIndexDirectoryName holds, beside the sheets, one small file per video's bytes and version
// saying what cache.db keeps of its pictures (D649 §5): a cache.db whose pictures are thrown out
// keeps the sheets still on disk by it.
const trickplayIndexDirectoryName = "index"

// trickplayIndexSuffix ends each index file's name.
const trickplayIndexSuffix = ".json"

// ErrBadTrickplayIndexName is an index's name that is not a payload hash in lower-case hex and a
// version above zero.
var ErrBadTrickplayIndexName = errors.New("not a trickplay index's name")

// trickplayIndexPattern is an index file's name before its suffix: the payload hash in lower-case
// hex, a dash, and the version in decimal.
var trickplayIndexPattern = regexp.MustCompile(`^((?:[0-9a-f]{2}){1,64})-([1-9]\d{0,17})$`)

// TrickplayIndexName names one index file: the bytes' payload hash in lower-case hex and the version
// of their pictures it says.
type TrickplayIndexName struct {
	PayloadHashHex string
	Version        int64
}

// fileName is the name's file: "<payload hex>-<version>.json".
func (name TrickplayIndexName) fileName() (string, error) {
	base := name.PayloadHashHex + "-" + strconv.FormatInt(name.Version, 10)
	if !trickplayIndexPattern.MatchString(base) {
		return "", fmt.Errorf("%q: %w", base, ErrBadTrickplayIndexName)
	}
	return base + trickplayIndexSuffix, nil
}

// WriteTrickplayIndex stores one index file, whole and atomically, mode 0600.
func (directories *Directories) WriteTrickplayIndex(name TrickplayIndexName, contents []byte) (err error) {
	fileName, err := name.fileName()
	if err != nil {
		return err
	}
	indexes, err := directories.openTrickplayIndexes(true)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close the trickplay index", indexes.Close())) }()
	if err := atomics.WriteFile(indexes, fileName, contents, fileMode); err != nil {
		return fmt.Errorf("write trickplay index %s: %w", fileName, err)
	}
	return nil
}

// ReadTrickplayIndex reads one index file; ErrNotFound when it is not there.
func (directories *Directories) ReadTrickplayIndex(name TrickplayIndexName) (contents []byte, err error) {
	fileName, err := name.fileName()
	if err != nil {
		return nil, err
	}
	indexes, err := directories.openTrickplayIndexes(false)
	if errors.Is(err, os.ErrNotExist) {
		return nil, fmt.Errorf("trickplay index %s: %w", fileName, ErrNotFound)
	}
	if err != nil {
		return nil, err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close the trickplay index", indexes.Close())) }()
	contents, err = indexes.ReadFile(fileName)
	if errors.Is(err, os.ErrNotExist) {
		return nil, fmt.Errorf("trickplay index %s: %w", fileName, ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("read trickplay index %s: %w", fileName, err)
	}
	return contents, nil
}

// RemoveTrickplayIndex removes one index file; one already gone is not an error.
func (directories *Directories) RemoveTrickplayIndex(name TrickplayIndexName) (err error) {
	fileName, err := name.fileName()
	if err != nil {
		return err
	}
	indexes, err := directories.openTrickplayIndexes(false)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, errs.WrapIf("close the trickplay index", indexes.Close())) }()
	return ignoreMissing(errs.WrapIf("remove trickplay index "+fileName, indexes.Remove(fileName)))
}

// ListTrickplayIndexes lists every index file stored; a name the store does not make is skipped.
func (directories *Directories) ListTrickplayIndexes() (names []TrickplayIndexName, err error) {
	cache, err := os.OpenRoot(directories.cacheDirectory)
	if err != nil {
		return nil, fmt.Errorf("open the cache directory: %w", err)
	}
	defer readonly.Close(cache)
	entries, err := fs.ReadDir(cache.FS(), path.Join(trickplayDirectoryName, trickplayIndexDirectoryName))
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("list the trickplay indexes: %w", err)
	}
	for _, entry := range entries {
		base, isIndex := strings.CutSuffix(entry.Name(), trickplayIndexSuffix)
		parts := trickplayIndexPattern.FindStringSubmatch(base)
		if !isIndex || !entry.Type().IsRegular() || parts == nil {
			continue
		}
		version, parseErr := strconv.ParseInt(parts[2], 10, 64)
		if parseErr != nil {
			continue
		}
		names = append(names, TrickplayIndexName{PayloadHashHex: parts[1], Version: version})
	}
	return names, nil
}

// openTrickplayIndexes opens the trickplay index directory, creating it when asked, through
// os.Root, so no name can reach outside it.
func (directories *Directories) openTrickplayIndexes(shouldCreate bool) (*os.Root, error) {
	cache, err := os.OpenRoot(directories.cacheDirectory)
	if err != nil {
		return nil, fmt.Errorf("open the cache directory: %w", err)
	}
	defer readonly.Close(cache)
	relative := path.Join(trickplayDirectoryName, trickplayIndexDirectoryName)
	if shouldCreate {
		if err = cache.MkdirAll(relative, directoryMode); err != nil {
			return nil, fmt.Errorf("create %s: %w", relative, err)
		}
	}
	indexes, err := cache.OpenRoot(relative)
	if err != nil {
		return nil, fmt.Errorf("open %s: %w", relative, err)
	}
	return indexes, nil
}
