> **ABOUTME:** Principle §42: A test serves the behaviour we intend; it is never a reason to keep another.

# §42 — A test serves the behaviour we intend; it is never a reason to keep another

**When the behaviour a test pins is itself the fault, the test changes with the code.** A test
records what was intended when it was written. Once that intent is found wrong, the test is wrong
with it, and a design shaped to leave it green keeps the fault and adds a mechanism beside it (the
owner, 2026-12-03: "We shouldn't be catering to the tests; the tests cater to the implementation we
intend").

The core handed a cast to its Chromecast by a new credential at every hand, and the Chromecast took
a new credential for a move to another session: on production it went black for five seconds when a
connection dropped, and loaded its film again at every next episode. Three tests of the core
asserted the new credential at each hand. The lead, finding them, kept the credential as it was and
had the receiver tell a move another way, then put "is a new credential at every hand still right"
to the owner as a question for the morning. The tests had pinned the fault; the answer was to
change what they say (A112).

**This is not leave to weaken a test** (AGENTS.md rule 5). A test that fails because the change is
wrong stays as it is. What changes is a test whose assertion states the behaviour being removed on
purpose: the owner is told which tests and what they will say instead, and the commit carries
`Test-Weakened:` with that reason. Every other thing the test checks is kept.

**Bites when:** a fix is being shaped around an existing assertion, a second mechanism is added so
that a first may stay as tested, or "the tests require it" is the only reason given for a
behaviour.
