// SPDX-License-Identifier: AGPL-3.0-or-later

import Foundation

/// Every string a person sees from the menu-bar program, in English, in one place, so that its
/// wording is read and changed together and a translation later has one file to start from.
public enum Words {
    /// The icon's name for VoiceOver.
    public static let iconDescription = "Orpheum"

    public static let checking = "Checking Orpheum…"
    public static let running = "Orpheum is running"
    public static let starting = "Orpheum is starting"
    public static let stopped = "Orpheum is stopped"

    public static func startingWithDetail(_ detail: String) -> String {
        "Orpheum is starting: \(detail)"
    }

    public static func problem(_ reason: String) -> String {
        "Orpheum has a problem: \(reason)"
    }

    public static let openOrpheum = "Open Orpheum"
    public static let quitMenu = "Quit Orpheum's Menu"

    public static func version(_ release: String?) -> String {
        guard let release else {
            return "Version unknown"
        }
        return "Version \(release)"
    }

    // The words of a state, which ServerState.of puts in its detail or reason.

    /// The detail of a server updating its database; the server's own detail says "step 3 of 7".
    static func migrating(_ step: String?) -> String {
        guard let step else {
            return "updating its database"
        }
        return "updating its database, \(step)"
    }

    static let noReasonGiven = "it gave no reason"
    static let unreadableAnswer = "its answer could not be read"
    static let notAnswering = "it does not answer"
    static let cannotReach = "it cannot be reached"
    public static let badAddress = "\(ServerAddress.environmentKey) is not an http address"

    static func answeredHTTPStatus(_ status: Int) -> String {
        "it answered HTTP \(status)"
    }

    static func unknownStatus(_ status: String) -> String {
        "it says it is \(status)"
    }
}
