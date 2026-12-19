# Out of scope

Not part of this revamp. If a slice runs into one of these, leave it as it is, note it in the
slice report, and go on.

- **Account, device and server screens.** Their content and layout wait for a later fixup:
  `/account`, `/this-device`, `/your-libraries`, `/sound-timing`, `/switch-user`, `/about`, and
  every admin page (`/needs-attention`, `/identify`, `/libraries…`, `/users…`, `/settings`,
  `/jobs`, `/failed-files`, `/system`, `/network`, `/update`). This revamp changes only where they
  are reached from (R80–R82) and moves three things off them: the debug switch (R72, to Server ›
  Developer, which may be a single new page), Audio delay and the quality defaults (R62, R63, to
  device settings, placed where device settings are today).
- **Admin route refusal.** The client only hides admin links; no route refuses a viewer. Worth
  fixing, but it is server work; record it in `code-debt.md` if it is not there.
- **Native apps** (R91). Only the web client is built; nothing in it may rule the native rulings
  out.
- **The television layout** (D740 §9). Untouched, except that it reads the one store.
- **Sound work on the server.** Loudness measured at scan time (R60) needs the scanner; it is its
  own plan. The web slice builds the Voices ↔ Film balance, ducking and voice levelling, and treats
  a film without a measured loudness as level.
- **Visual restyling.** Colours, type and spacing stay as tokens.css has them, apart from the size
  tokens in `components.md`. impeccable's styling commands are not used (PLAYBOOK.md).
