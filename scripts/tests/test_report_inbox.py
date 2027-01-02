# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the sent reports' drain (D920 §6): each queued report is written whole before its
# ABOUTME: delete, a fetch cut short loses nothing and writes nothing twice, and a session says what is owed.
import datetime
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import report_inbox  # noqa: E402

# connectd's `reports` over a folder of its own, as Connect's cmd/connectd/reports.go answers: a
# delete of a name in FAIL_DELETE fails, as a connection cut before it would.
FAKE = r"""
import json, os, sys
queue, action = sys.argv[1], sys.argv[4:]  # fake.py <queue> connectd reports <action>
names = sorted(name for name in os.listdir(queue) if name.endswith(".json"))
if action == ["list"]:
    for name in names:
        print(f"{name}\t{os.path.getsize(os.path.join(queue, name))}")
elif action[0] == "show" and action[1] in os.environ.get("VANISH", ""):
    os.remove(os.path.join(queue, action[1]))  # a full queue dropped it as the drain reached it
    sys.exit("no such report")
elif action[0] == "show" and action[1] in names:
    print(open(os.path.join(queue, action[1])).read())
elif action[0] == "delete" and action[1] in names and action[1] not in os.environ.get("FAIL_DELETE", ""):
    os.remove(os.path.join(queue, action[1]))
    with open(os.path.join(queue, "deleted.log"), "a") as log:
        log.write(action[1] + "\n")
else:
    sys.exit("no such report")
"""

FIRST = "20270102T120000Z-000000001.json"
SECOND = "20270102T120500Z-000000002.json"
NOW = datetime.datetime(2027, 1, 2, 13, 0, tzinfo=datetime.UTC)


def report(markdown: str) -> str:
    return json.dumps({"kind": "filing", "version": "0.16.0", "receivedAt": "2027-01-02T12:00:00Z",
                       "markdown": markdown})


class Drain(unittest.TestCase):
    def setUp(self) -> None:
        self.scratch = Path(tempfile.mkdtemp())
        self.queue = self.scratch / "queue"
        self.queue.mkdir()
        (self.scratch / "fake.py").write_text(FAKE)
        self.place = self.scratch / "ops" / report_inbox.FOLDER
        self.place.mkdir(parents=True)
        self.command = [sys.executable, str(self.scratch / "fake.py"), str(self.queue), "connectd"]
        self.kept = self.scratch / "fetched"
        (self.queue / FIRST).write_text(report("# Filed wrongly\n\nfilm 1\n"))
        (self.queue / SECOND).write_text(report("# Another\n"))

    def deleted(self) -> list[str]:
        log = self.queue / "deleted.log"
        return log.read_text().split() if log.exists() else []

    def test_fetch_WritesEachReportWholeThenDeletesItOldestFirst(self) -> None:
        said = report_inbox.fetch(self.place, self.command, self.kept, NOW)
        self.assertIn("2 report(s) fetched", said)
        self.assertEqual((self.place / "inbox" / FIRST).read_text().strip(), report("# Filed wrongly\n\nfilm 1\n"))
        self.assertTrue((self.place / "inbox" / SECOND).is_file())
        self.assertEqual(self.deleted(), [FIRST, SECOND])
        self.assertEqual(report_inbox.last_fetch(self.kept), NOW)
        self.assertEqual(sorted(path.name for path in (self.place / "inbox").iterdir()), [FIRST, SECOND])

    def test_fetch_CutShortLosesNothingAndASecondWritesNothingTwice(self) -> None:
        with mock.patch.dict(os.environ, {"FAIL_DELETE": SECOND}):
            with self.assertRaises(report_inbox.DrainError):
                report_inbox.fetch(self.place, self.command, self.kept, NOW)
        self.assertTrue((self.place / "inbox" / SECOND).is_file(), "written before its delete was asked")
        self.assertTrue((self.queue / SECOND).is_file(), "still queued")
        self.assertIsNone(report_inbox.last_fetch(self.kept), "a fetch that stopped is not the day's")
        (self.place / "inbox" / SECOND).write_text("read and annotated")  # a copy held is not rewritten
        said = report_inbox.fetch(self.place, self.command, self.kept, NOW)
        self.assertIn("0 report(s) fetched", said)
        self.assertIn("1 already held", said)
        self.assertEqual((self.place / "inbox" / SECOND).read_text(), "read and annotated")
        self.assertEqual(self.deleted(), [FIRST, SECOND])

    def test_fetch_RefusesWhatIsNotAReportBeforeWritingOrDeleting(self) -> None:
        (self.queue / SECOND).write_text(json.dumps({"kind": "filing"}))
        with self.assertRaises(report_inbox.DrainError):
            report_inbox.fetch(self.place, self.command, self.kept, NOW)
        self.assertFalse((self.place / "inbox" / SECOND).exists())
        self.assertEqual(self.deleted(), [FIRST])
        with self.assertRaises(report_inbox.DrainError):
            report_inbox.queued("../../etc/passwd\t12\n")

    def test_fetch_CountsAReportTheFullQueueDroppedMidwayAndGoesOn(self) -> None:
        with mock.patch.dict(os.environ, {"VANISH": FIRST}):
            said = report_inbox.fetch(self.place, self.command, self.kept, NOW)
        self.assertIn("1 report(s) fetched", said)
        self.assertIn("1 dropped by the full queue", said)
        self.assertTrue((self.place / "inbox" / SECOND).is_file())
        self.assertEqual(self.deleted(), [SECOND])
        self.assertEqual(report_inbox.last_fetch(self.kept), NOW)

    def test_done_MovesAReadReportOutOfTheInboxAndAFetchDoesNotBringItBack(self) -> None:
        with mock.patch.dict(os.environ, {"FAIL_DELETE": FIRST}):
            with self.assertRaises(report_inbox.DrainError):
                report_inbox.fetch(self.place, self.command, self.kept, NOW)
        report_inbox.done(self.place, FIRST)
        self.assertTrue((self.place / "read" / FIRST).is_file())
        report_inbox.fetch(self.place, self.command, self.kept, NOW)
        self.assertFalse((self.place / "inbox" / FIRST).exists())
        with self.assertRaises(report_inbox.DrainError):
            report_inbox.done(self.place, "../" + SECOND)

    def test_owed_SaysTheDaysFetchAndWhatWaitsUnread(self) -> None:
        self.assertIsNone(report_inbox.owed(self.place, self.kept), "no queue named: nothing owed")
        (self.place / report_inbox.REMOTE).write_text("ssh host connectd\n")
        with mock.patch.dict(os.environ, {report_inbox.TODAY_VARIABLE: "2027-01-02"}):
            self.assertIn("fetch of sent reports is owed", report_inbox.owed(self.place, self.kept) or "")
            report_inbox.fetch(self.place, self.command, self.kept, NOW)
            said = report_inbox.owed(self.place, self.kept) or ""
            self.assertNotIn("owed", said)
            self.assertIn(f"2 sent report(s) wait unread", said)
            self.assertIn(FIRST, said)
            report_inbox.done(self.place, FIRST)
            report_inbox.done(self.place, SECOND)
            self.assertIsNone(report_inbox.owed(self.place, self.kept))
        with mock.patch.dict(os.environ, {report_inbox.TODAY_VARIABLE: "2027-01-03"}):
            self.assertIn("The last was 2027-01-02", report_inbox.owed(self.place, self.kept) or "")

    def test_remote_IsTheOneLineSplitAndItsAbsenceSaysWhatToWrite(self) -> None:
        with self.assertRaises(report_inbox.DrainError) as refused:
            report_inbox.remote(self.place)
        self.assertIn("/srv/connect/up.sh connectd", str(refused.exception))
        (self.place / report_inbox.REMOTE).write_text("ssh -i '/a key' root@host /srv/connect/up.sh connectd\n")
        self.assertEqual(report_inbox.remote(self.place),
                         ["ssh", "-i", "/a key", "root@host", "/srv/connect/up.sh", "connectd"])


if __name__ == "__main__":
    unittest.main()
