# Slice 7: people

**Goal:** one clear main button, and rows that fit a phone.

- **Rulings:** K30–K33. **Mockup:** `people`.
- **Depends on:** nothing. **Server work:** none.

## Build

1. The entry and heading are People. The address stays `/users`.
2. Each section's buttons in its heading (Section's own actions, ui.md's catalogue). Accounts: Create
   account and Invite someone, the main one. Roles: Create role.
3. Rows stack in a narrow container (ui.md rule 9, 36rem), the note under the name.
4. "Reaches no library" on a role's row as well as in the choosers.

## Delete

`Makers` and `people__actions`.

## Tests

The buttons by section; a long note at 360 px wide stays under its name; everything
`people-invitations.test.tsx`, `people-dialogs.test.tsx` and `roles-section.test.tsx` hold of D399 and
D403 still holds.
