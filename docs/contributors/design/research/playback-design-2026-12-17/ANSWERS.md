# Answers to the implementer's questions (record as D736)

1. **Move to this device / another device**: none. Stop casting keeps your
   place; the page then offers "Resume at 33:45" with the usual picker. D388
   stands.
2. **Guest permissions**: start at none (watch and talk). Each new invite then
   defaults to what the host granted last time. Supersedes D271 §4 and D471.
3. **Where "last time" lives**: on the server, once per host account.
4. **Music bar**: there isn't one. One now-playing bar for every medium; its
   middle slot holds the medium's transport.
5. **TV**: a TV layout of the same shared components (boards 41–46), not a
   separate build. Sizes, focus style and rail behaviour are in the README's
   TV section.
6. **Rail**: D722 order. Home, favourite libraries that fit, Libraries, then
   Server, Manage and the account. Phone tabs unchanged.
7. **Titles in the boards**: invented, as are synopses.
8. **Moving the host (T1)**: "Host from here" on another device signed in to
   the host's account (board 47). Guests stay connected and see "<host> moved
   to <device> · <time>"; the old device becomes a normal one and says "Now
   hosting on <device>".
9. **Guest on a TV (T2)**: the guest joins on their phone and casts with
   "Play on…" (D722 §6). The phone is the remote and keeps the mic (board 48).
