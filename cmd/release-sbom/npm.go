// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// lockfileVersion is the lock file's version this reads: npm 7's and later, whose packages map
// names every package installed by its path.
const lockfileVersion = 3

// ErrNotALock is a lock file this cannot read.
var ErrNotALock = errors.New("not an npm lock file of lockfileVersion 3")

// developmentProperty marks an npm package only development needs (CycloneDX's npm taxonomy).
const developmentProperty = "cdx:npm:package:development"

// lockFile is what this reads of a lock file.
type lockFile struct {
	LockfileVersion int                    `json:"lockfileVersion"`
	Packages        map[string]lockPackage `json:"packages"`
}

// lockPackage is what this reads of a package the lock pins.
type lockPackage struct {
	Name      string `json:"name"`
	Version   string `json:"version"`
	Integrity string `json:"integrity"`
	// Wire name: npm's own key, true of a package linked from the workspace; in Go, a yes or no.
	IsLink bool `json:"link"`
	// Wire name: npm's own key, true of a package only development needs.
	IsDev bool `json:"dev"`
}

// lockReading is how a lock file is read: as npm reads it, JSON.parse's last value of a key said
// twice kept.
const lockReading = strictjson.LastWins

// integrityAlgorithm is an integrity's algorithm as CycloneDX names it, and whether it names it.
func integrityAlgorithm(algorithm string) (string, bool) {
	switch algorithm {
	case "sha1":
		return "SHA-1", true
	case "sha256":
		return "SHA-256", true
	case "sha384":
		return "SHA-384", true
	case "sha512":
		return "SHA-512", true
	}
	return "", false
}

// npmPURL is the purl of npm package name at version, a scope's "@" encoded.
func npmPURL(name, version string) string {
	return withVersion("pkg:npm/"+purlPath(name), version)
}

// npmComponents are the packages contents, a lock file, pins under node_modules: not the root, a
// workspace or a link to one. A package installed at more than one path is one component, marked
// development only when every install of it is.
func npmComponents(contents []byte) ([]component, error) {
	var lock lockFile
	if err := lockReading.Unmarshal(contents, &lock); err != nil {
		return nil, fmt.Errorf("%w: %w", ErrNotALock, err)
	}
	if lock.LockfileVersion != lockfileVersion || lock.Packages == nil {
		return nil, fmt.Errorf("%w: lockfileVersion %d", ErrNotALock, lock.LockfileVersion)
	}
	byPURL := map[string]*component{}
	isDev := map[string]bool{}
	for path, pinned := range lock.Packages {
		name, isInstalled := installedName(path, pinned)
		if !isInstalled {
			continue
		}
		if name == "" || pinned.Version == "" {
			return nil, fmt.Errorf("%w: %q names no package and version", ErrNotALock, path)
		}
		purl := npmPURL(name, pinned.Version)
		if known, isKnown := byPURL[purl]; isKnown {
			isDev[purl] = isDev[purl] && pinned.IsDev
			if len(known.Hashes) == 0 {
				known.Hashes = integrityHashes(pinned.Integrity)
			}
			continue
		}
		each := library(name, pinned.Version, purl)
		each.Hashes = integrityHashes(pinned.Integrity)
		byPURL[purl], isDev[purl] = &each, pinned.IsDev
	}
	components := make([]component, 0, len(byPURL))
	for purl, each := range byPURL {
		if isDev[purl] {
			each.Scope = "excluded"
			each.Properties = []property{{Name: developmentProperty, Value: "true"}}
		}
		components = append(components, *each)
	}
	return components, nil
}

// installedName is the name of the package pinned at path, and whether it is one installed under
// node_modules: not the root, a workspace or a link to one.
func installedName(path string, pinned lockPackage) (string, bool) {
	const installs = "node_modules/"
	start := strings.LastIndex(path, installs)
	if start < 0 || pinned.IsLink {
		return "", false
	}
	if pinned.Name != "" {
		return pinned.Name, true
	}
	return path[start+len(installs):], true
}

// integrityHashes are an integrity's hashes, "<algorithm>-<base64>" each, in hexadecimal; one of an
// algorithm CycloneDX does not name, or that does not decode, is left out.
func integrityHashes(integrity string) []hash {
	var hashes []hash
	for each := range strings.FieldsSeq(integrity) {
		algorithm, encoded, _ := strings.Cut(each, "-")
		name, isKnown := integrityAlgorithm(algorithm)
		digest, err := base64.StdEncoding.DecodeString(encoded)
		if isKnown && err == nil && len(digest) > 0 {
			hashes = append(hashes, hash{Alg: name, Content: hex.EncodeToString(digest)})
		}
	}
	return hashes
}
