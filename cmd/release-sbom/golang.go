// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"runtime/debug"
	"strings"
)

// goSumProperty names a module's go.sum hash, which CycloneDX has no algorithm for.
const goSumProperty = "orpheum:go:sum"

// golangPURL is the purl of Go module path at version.
func golangPURL(path, version string) string {
	return withVersion("pkg:golang/"+purlPath(path), version)
}

// goComponents are the modules info records the binary built with, each replacement in place of
// what it replaces, and the Go standard library at the toolchain's version.
func goComponents(info *debug.BuildInfo) []component {
	toolchain, _, _ := strings.Cut(info.GoVersion, " ")
	components := []component{library("std", toolchain, golangPURL("std", toolchain))}
	for _, module := range info.Deps {
		if module.Replace != nil {
			module = module.Replace
		}
		each := library(module.Path, module.Version, golangPURL(module.Path, module.Version))
		if module.Sum != "" {
			each.Properties = []property{{Name: goSumProperty, Value: module.Sum}}
		}
		components = append(components, each)
	}
	return components
}

// library is a library component, its reference its purl.
func library(name, version, purl string) component {
	return component{Type: "library", BOMRef: purl, Name: name, Version: version, PURL: purl}
}
