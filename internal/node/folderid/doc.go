// SPDX-License-Identifier: AGPL-3.0-or-later

// Package folderid keeps the core's ids of the node's folders, its configured roots and the library
// folders on it, as the core names them in its hello's reply and each poll's answer
// (nodeproto.HelloReply.Folders): what the node's lines at INFO and above name a folder by, rootId,
// in place of its path, which is said at DEBUG alone (go.md §10, proposals-2026-12-02 E1). One Index
// is shared by the agent, which takes the core's names, and the watcher and the byte server, which
// name folders by it.
//
// # Invariants
//
//   - A folder is named by the id the core last gave its path, 0 for a path the core named none for;
//     nil names, from a core that sends none, leave the last; the path is said beside the id at
//     DEBUG alone. TestIndex_NamesAFolderByTheIDTheCoreLastGaveItsPath.
//
// # Read before changing
//
//   - proposals-2026-12-02 E1: a folder's id, kept by the core, handed to the node.
//   - go.md §10: paths and names are never at INFO or above.
//
// # Where to change
//
//   - folderid.go: the index, how it takes the core's names and how it says a folder's id.
package folderid
