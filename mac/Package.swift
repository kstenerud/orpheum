// swift-tools-version:5.9
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The tools version must be the file's first line, so here alone the licence line comes second.

import PackageDescription

// Orpheum's menu-bar program (D601 §2): a thin AppKit shell, OrpheumMenu, over a library with no
// AppKit in it, OrpheumMenuCore, which the tests cover. No package outside Apple's SDK is used.
let package = Package(
    name: "OrpheumMenu",
    platforms: [.macOS(.v14)],
    targets: [
        .target(name: "OrpheumMenuCore"),
        .executableTarget(name: "OrpheumMenu", dependencies: ["OrpheumMenuCore"]),
        .testTarget(name: "OrpheumMenuCoreTests", dependencies: ["OrpheumMenuCore"]),
    ]
)
