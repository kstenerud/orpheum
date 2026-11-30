// SPDX-License-Identifier: AGPL-3.0-or-later

import XCTest
@testable import OrpheumMenuCore

/// What a person reads in the menu for each state, and the icon each shows.
final class MenuTextTests: XCTestCase {
    func testEachStateSaysItselfInWords() {
        XCTAssertEqual(MenuText(state: .checking, release: nil).stateLine, "Checking Orpheum…")
        XCTAssertEqual(MenuText(state: .running, release: nil).stateLine, "Orpheum is running")
        XCTAssertEqual(MenuText(state: .starting(detail: nil), release: nil).stateLine, "Orpheum is starting")
        XCTAssertEqual(
            MenuText(state: .starting(detail: "updating its database, step 3 of 7"), release: nil).stateLine,
            "Orpheum is starting: updating its database, step 3 of 7")
        XCTAssertEqual(MenuText(state: .stopped, release: nil).stateLine, "Orpheum is stopped")
        XCTAssertEqual(
            MenuText(state: .problem(reason: "it does not answer"), release: nil).stateLine,
            "Orpheum has a problem: it does not answer")
    }

    func testEachStateHasItsOwnSymbol() {
        let states: [ServerState] = [
            .checking, .running, .starting(detail: nil), .stopped, .problem(reason: "x"),
        ]
        let symbols = Set(states.map { MenuText(state: $0, release: nil).symbolName })
        XCTAssertEqual(symbols.count, states.count)
    }

    func testTheVersionLineSaysTheReleaseOrThatItIsUnknown() {
        XCTAssertEqual(MenuText(state: .running, release: "v0.8.18").versionLine, "Version v0.8.18")
        XCTAssertEqual(MenuText(state: .stopped, release: nil).versionLine, "Version unknown")
    }

    func testALongReasonIsCutToOneShortLine() {
        let reason = String(repeating: "a", count: 200) + "\nsecond line"
        let line = MenuText(state: .problem(reason: reason), release: nil).stateLine
        XCTAssertFalse(line.contains("\n"))
        XCTAssertTrue(line.hasSuffix("…"))
        XCTAssertEqual(line, "Orpheum has a problem: " + String(repeating: "a", count: MenuText.longestDetail - 1) + "…")
    }

    func testAShortReasonIsKeptWhole() {
        XCTAssertEqual(shortened("disk full", to: 60), "disk full")
        XCTAssertEqual(shortened("disk full\nat /data", to: 60), "disk full")
    }
}
