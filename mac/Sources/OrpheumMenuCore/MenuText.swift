// SPDX-License-Identifier: AGPL-3.0-or-later

import Foundation

/// What the menu shows for a state and a version: its first line, its version line and the icon's
/// SF Symbol. The AppKit shell only copies these into the menu, so the tests read what a person sees.
public struct MenuText: Equatable, Sendable {
    public let stateLine: String
    public let versionLine: String
    public let symbolName: String

    /// The longest reason or detail the first line holds before it is cut with an ellipsis: a menu
    /// line is one line, and the server's reasons can be a whole error.
    public static let longestDetail = 60

    public init(state: ServerState, release: String?) {
        switch state {
        case .checking:
            stateLine = Words.checking
            symbolName = "ellipsis.circle"
        case .running:
            stateLine = Words.running
            symbolName = "play.circle"
        case .starting(let detail):
            if let detail {
                stateLine = Words.startingWithDetail(shortened(detail, to: MenuText.longestDetail))
            } else {
                stateLine = Words.starting
            }
            symbolName = "hourglass"
        case .stopped:
            stateLine = Words.stopped
            symbolName = "stop.circle"
        case .problem(let reason):
            stateLine = Words.problem(shortened(reason, to: MenuText.longestDetail))
            symbolName = "exclamationmark.triangle"
        }
        versionLine = Words.version(release)
    }
}

/// The text's first line, cut to at most limit characters, the last of them an ellipsis when cut.
func shortened(_ text: String, to limit: Int) -> String {
    let firstLine = text.split(separator: "\n", maxSplits: 1, omittingEmptySubsequences: false).first.map(String.init) ?? ""
    guard firstLine.count > limit else {
        return firstLine
    }
    return String(firstLine.prefix(limit - 1)) + "…"
}
