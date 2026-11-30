// SPDX-License-Identifier: AGPL-3.0-or-later

import Foundation
import XCTest
@testable import OrpheumMenuCore

/// The state the menu reads from the server's health answer (internal/core/api/health.go).
final class ServerStateTests: XCTestCase {
    private func health(_ json: String, status: Int = 200) -> ServerState {
        ServerState.of(httpStatus: status, body: Data(json.utf8))
    }

    func testReadyIsRunning() {
        XCTAssertEqual(health(#"{"status":"ready","reasons":[]}"#), .running)
    }

    func testStartingIsStartingWithItsDetail() {
        XCTAssertEqual(health(#"{"status":"starting","reasons":null}"#), .starting(detail: nil))
        XCTAssertEqual(
            health(#"{"status":"starting","detail":"opening the database","reasons":[]}"#),
            .starting(detail: "opening the database"))
    }

    func testMigratingIsStartingAndSaysTheStep() {
        XCTAssertEqual(
            health(#"{"status":"migrating","detail":"step 3 of 7","reasons":[]}"#),
            .starting(detail: "updating its database, step 3 of 7"))
        XCTAssertEqual(
            health(#"{"status":"migrating","reasons":[]}"#), .starting(detail: "updating its database"))
    }

    func testDegradedIsAProblemSayingTheDetailBeforeTheReasons() {
        XCTAssertEqual(
            health(#"{"status":"degraded","detail":"the database","reasons":["disk full"]}"#, status: 503),
            .problem(reason: "the database"))
        XCTAssertEqual(
            health(#"{"status":"degraded","reasons":["", "disk full"]}"#, status: 503),
            .problem(reason: "disk full"))
        XCTAssertEqual(
            health(#"{"status":"degraded","reasons":null}"#, status: 503), .problem(reason: "it gave no reason"))
    }

    func testAnUnknownStatusIsAProblemNamingIt() {
        XCTAssertEqual(health(#"{"status":"sleeping","reasons":[]}"#), .problem(reason: "it says it is sleeping"))
    }

    func testAnUnexpectedHTTPStatusIsAProblem() {
        XCTAssertEqual(health("not found", status: 404), .problem(reason: "it answered HTTP 404"))
    }

    func testABodyThatIsNotTheHealthAnswerIsAProblem() {
        XCTAssertEqual(health("<html></html>"), .problem(reason: "its answer could not be read"))
    }

    func testARefusedConnectionIsStopped() {
        XCTAssertEqual(ServerState.of(failure: URLError(.cannotConnectToHost)), .stopped)
    }

    func testATimeoutIsAProblemNotStopped() {
        XCTAssertEqual(ServerState.of(failure: URLError(.timedOut)), .problem(reason: "it does not answer"))
    }

    func testAnyOtherFailureIsAProblem() {
        struct Other: Error {}
        XCTAssertEqual(ServerState.of(failure: URLError(.badURL)), .problem(reason: "it cannot be reached"))
        XCTAssertEqual(ServerState.of(failure: Other()), .problem(reason: "it cannot be reached"))
    }
}
