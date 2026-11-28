# Changelog

What changed in each released version of pi-ide-context, and what you need to do
about it. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [semantic versioning](https://semver.org/spec/v2.0.0.html).

The `## [x.y.z]` section for a version is what the publish workflow posts as
that version's [GitHub release](https://github.com/Andy8647/pi-ide-context/releases)
notes, so write it for someone reading the releases page, not for someone reading
the diff. A tag with no section here fails the release before anything reaches npm.

## [0.7.0] - 2026-11-28

### Changed

- **A selection is sent for as long as it is selected.** The 60-second window is
  gone: while an editor is connected, anything you have selected in it goes with
  the next message, however long ago you made it. Picking a `/skill:` command and
  typing a question used to run past the window and drop the selection
  ([#13](https://github.com/Andy8647/pi-ide-context/issues/13)). Clear the
  selection in the editor to send only the file and cursor. The `/ide` list still
  shows when each editor was last active.
- **Neovim decides when a selection is over.** After `<Esc>` the selection still
  counts while the cursor stays put, so select-then-switch-to-pi works; moving the
  cursor, editing the text, or switching buffers drops it. Update the Neovim plugin
  together with the pi extension: an older plugin keeps reporting its last
  selection, which the extension would now send every time.

### Fixed

- **Neovim no longer reports text a visual delete just replaced.** After `Vjd`
  the old marks pointed at the lines that moved up, and their new text was
  reported as the selection.

## [0.6.4] - 2026-11-12

### Added

- **The editor's top rule says what the next message will carry.** With Starline
  0.13 or newer, a fresh selection puts `6 lines selected in main.ts` on the right
  end of the editor border, and the hint clears the moment it goes stale, so what
  is on screen is exactly what the prompt carries. It rides Starline's new editor
  hint API; without Starline nothing is published and the status glyph is the only
  signal.

### Changed

- **The status line spells the selection out when nothing else can.** With
  Starline installed the sentence `6 lines selected in patient.ts` goes on the
  editor's top rule and the status only appends the count (`17L`); without
  Starline the status line is the only channel with room, so it says the whole
  thing, file name included. Before this, a fresh selection left both channels
  silent.

### Fixed

- **Neovim: deleting a visual line selection no longer errors.** `GVkd`, or any
  visual line delete whose lines the selection was anchored on, raised `attempt to
  get length of local 'last'`, and because the error escaped the `ModeChanged`
  callback the state file kept the selection that had just been deleted. Marks past
  the end of the buffer are now clamped, and a range that no longer exists is
  reported as no selection.

## [0.6.3] - 2026-11-04

### Fixed

- **JetBrains: the plugin now verifies on the IDE versions it claims to
  support.** The declared floor was 2025.2, but the table view reads
  `DataGridContainer`, which only exists from 2025.3. Marketplace's verifier
  rejected the 0.6.1 and 0.6.2 uploads on IDEA 2025.2 for referencing a class
  that is not there, so the floor is 2025.3 (build 253). 2025.3 through the
  2026.3 release candidate verify clean.
- **JetBrains: the custom extension point is declared where 2026.3 expects it.**
  `<extensionPoint>` sat directly under `<idea-plugin>`; the 2026.3 parser only
  accepts it inside `<extensionPoints>` and logged `Unknown element:
  extensionPoint` at startup, which left the database context unregistered.

## [0.6.2] - 2026-11-04

### Fixed

- **Neovim: the first selection in a buffer now reaches pi.** Entering visual
  mode (`v`, `V`, block `Ctrl-V`) in a buffer that had never had a selection
  reported none, so the selection was missing from both the injected context and
  the user message's quote line until you left visual mode and selected again.
  The client no longer waits for Vim's `'<` mark, which Vim writes only when
  visual mode is left.

## [0.6.1] - 2026-10-28

### Added

- Gitignore-style exclusions for automatic IDE context, without disconnecting the
  editor. Global rules live in `~/.pi/agent/ide-context.ignore`; project rules in
  `.pi/ide-context.local.ignore` extend them and support `!` exceptions.
  Excluded files contribute no context block, selection quote or selection entry.
  Rule edits take effect on the next prompt. The Starline bubble indicates when
  automatic context is excluded.
- TeX-family status icons for `tex`, `latex`, `plaintex` and `bibtex`, with filename
  fallbacks for `.tex`, `.ltx`, `.bib`, `.sty`, `.cls` and `.bst`.

### Fixed

- Selection quotes and session metadata now use the selection actually injected,
  rather than re-reading a potentially different file after the prompt starts.
- JetBrains database context uses the current column-type API, fixing plugin
  compilation against recent IDE versions.

## [0.6.0] - 2026-10-26

JetBrains IDEs, and a picker that can tell WebStorm from DataGrip.

### Added

- **A JetBrains client.** `editors/jetbrains/` is a Kotlin plugin for the IntelliJ
  Platform: WebStorm, PyCharm, IDEA, DataGrip, GoLand, PhpStorm, RubyMine, CLion,
  Rider and Android Studio all load the same artifact, because it depends on
  `com.intellij.modules.platform` and nothing else. Install it from the release
  zip (Settings → Plugins → ⚙ → Install Plugin from Disk) — it is not on the
  JetBrains Marketplace yet.
- **`product` in the protocol.** Every JetBrains IDE reports `app: "jetbrains"`, so
  the picker showed four identical rows. The client now sends the product name too,
  and the status glyph and row label resolve through it: eleven product marks, none
  of which falls back to a box.
- **DataGrip table context.** With the Database plugin present (DataGrip, IDEA
  Ultimate), a table view sends a `database` block — table, data source, schema,
  primary key, columns, foreign keys with their delete rules, the active filter and
  the selected cell's value. pi renders it as a compact summary instead of DDL:
  40 columns, 10 foreign keys, a 200-character cell, binary values as `<N bytes>`.
  Nothing here is a database round trip; it comes from what the IDE already knows.
- **`PI_IDE_DEBUG=1`** logs the click path's timings to `/tmp/pi-ide/debug.log`,
  which is how the delay below was found rather than guessed.

### Changed

- **The bubble lists every live editor** (up to 12) instead of the first five, and
  past the cap it says how many it hid and opens the picker.
- **`/ide` connects without a picker when exactly one editor is live.**
- **The picker and the bubble open instantly.** Both used to wait on a status-file
  read; in a long session that read measured ~900 ms, which was the whole "slight
  delay" before a bubble appeared. The click path now paints from the last polled
  snapshot, reads the files behind it, and uses sync `fs` for them — the
  `fs/promises` callbacks were queuing behind the event loop for that long.
- **The bubble redraws only when something changed**, instead of forcing a full
  re-render of the transcript every second while it is open.
- **Bubble rows are column-aligned**, with the filename clipped from the left
  rather than the directory column being dropped outright.

## [0.5.1] - 2026-10-25

The npm card now looks like the project. No behaviour changed.

### Added

- **A cover.** `assets/cover.svg` is the same 16:9 layout pi-tidy uses — name,
  pitch, four claims, install line, and one panel showing the picked lines
  turning into the block the next prompt carries. The PNG next to it is the same
  file rendered at 2x, and `pi.image` points at it, so the pi package listing and
  the README both start with the same picture.

### Changed

- **The npm listing describes the whole extension.** The description names
  Obsidian, the keywords cover the three editors and the feature, and `homepage`
  is no longer empty.

## [0.5.0] - 2026-10-25

The status line becomes a pill you can click. It shows the connected editor and the
file's language as two glyphs instead of a filename, stays visible while nothing is
connected, and opens a picker with the other live editors and a disconnect row.

### Changed

- **The status text is two Nerd Font glyphs, not a filename.** It used to read
  `in deep-q-learning.md` (or `5 lines selected in main.ts`), which spends permanent
  footer width on a name that changes every time you switch buffers. It is now the
  editor's own mark — Neovim, VS Code, Obsidian — followed by the current file's
  language glyph. The bubble carries the name, the cursor and the selection. The
  protocol is unchanged: the glyphs are chosen pi-side from `app` and
  `active_buffer.language`.

- **The editor marks need a current Nerd Fonts patch.** VS Code uses
  `cod-vscode` (U+EC29) and Obsidian `custom-obsidian` (U+E6BB). Maple Mono 7.9
  ships an older Nerd Fonts set without either, where a missing glyph renders as
  junk rather than a box; Maple Mono 8.0 (beta) has both. On an older font, set
  `icons.mode: "ascii"` in Starline or expect those two marks to look wrong.

- **The status is always published.** A generic editor mark stands in while nothing
  is connected, so the pill is a permanent target rather than appearing and
  disappearing. Disconnecting returns to that mark instead of clearing the status.

### Added

- **Clicking the pill opens a picker** (with pi-starline 0.4+). It lists the
  connected editor with its file, cursor and selection, every other live editor with
  its own mark — click one to switch — and a `Disconnect` row. Add
  `extensionStatus:pi-ide` to `pill.segments`; do not also set
  `extensionStatuses.icons["pi-ide"]`, since the extension now publishes its own
  glyphs and the static one would be a second icon in front.

## [0.4.2] - 2026-09-22

Obsidian files are now injected with their real path, so the model can actually
open the note you are looking at.

### Fixed

- **The injected `File` path is always absolute.** Obsidian writes
  `active_buffer.file` as a vault-relative path (protocol v0.2), and it was
  injected verbatim. The model has no way to know the vault root, so it resolved
  the path against pi's cwd — for an Obsidian vault on iCloud
  (`iCloud~md~obsidian`) and a project in `com~apple~CloudDocs` that lands on a
  path that does not exist, and `read` failed with `ENOENT` on a file sitting
  right there on disk. `write`/`edit` on such a path created a shadow
  `Career/review/…` tree inside the project directory instead. The pi side now
  resolves a relative `file` against `cwd` (the vault root) before injecting;
  nvim and VS Code already wrote absolute paths and are unaffected. Protocol
  unchanged — this is a reader-side fix.

## [0.4.1] - 2026-09-22

Sent messages now show what was selected in the editor when you asked.

### Added

- **Selection quote on your own messages.** When you send a prompt while an
  editor selection is fresh (≤ 60 s — the same freshness rule as context
  injection), the sent message renders a gray quote line inside its own box:
  `│ ↳ main.ts:40-45 · const foo = bar() …`. It rides pi's markdown
  transformer API, so it sits flush inside the message instead of a line below
  it, truncates to the current width, and never touches what the model
  receives. The selection data is persisted as a custom session entry, so the
  quote survives session resume.
- **Compatibility note:** with pi-starline's user-message styling you need
  pi-starline ≥ 0.3.6 — earlier versions bypass pi's markdown transformer
  pipeline entirely and the quote line silently doesn't render.

## [0.4.0] - 2026-09-20

Connecting is now fully manual, and `/ide` no longer decides which editors
"belong" to your project.

### Changed

- **BREAKING: No auto-connect.** Sessions never attach to an editor on their
own anymore — run `/ide` and pick one. Context injection only happens after an
explicit choice, so nothing gets stuffed into your prompts unless you asked for
it.
- **BREAKING: No project matching.** `/ide` lists every live editor (nvim / VS
Code / Obsidian) regardless of where it was started or which file it has open.
The tier-0/tier-1 cwd/file/argv evidence scoring is gone; the list shows each
editor's directory and launch args so you can tell instances apart yourself.
- **A dead editor no longer triggers reconnect logic.** When the connected
editor exits, the session disconnects with a notice; run `/ide` again to pick a
new one.

### Removed

- The project-matching code (`matchTier` and friends), the "No running editor
found in this project" warning, and all auto-discovery in the poller.

## [0.3.1] - 2026-09-18

`/ide` no longer says "no running editor found" when the editor is obviously in
the same project but was started from the directory above it.

### Fixed

- **Match an editor by project, not by exact `cwd`.** `cd ~/Projects && nvim
  my-project/` leaves nvim's `getcwd()` in `~/Projects`, while pi started in
  `my-project` had nothing to match — `/ide` reported "No running editor found in
  this project". The pi side now scores live editors and keeps the best
  non-empty tier: `cwd` equal to pi's (tier 0), or the editor's `cwd`, its active
  file, or a launch-argument directory being inside pi's cwd (tier 1, absolute
  paths only — Obsidian reports a vault-relative file). Tiers never mix, and a
  bare ancestor `cwd` is still not evidence, so `nvim ~/Projects` on a file from
  another project does not claim `~/Projects/x`.
- **The "not found" warning now says where the editors are.** Instead of a dead
  end, it lists live editors in other directories (`nvim (PID 45223,
  /Users/andy/Projects/UNSW)`), which names the mismatch in one line.
- **Neovim client: write state on `DirChanged`.** `:cd` / `:tcd` previously
  depended on a follow-up `CursorMoved` (and its 200 ms debounce) to refresh
  `cwd`; now the file is correct the moment the directory change completes.

### Added

- `npm run test` — `node --test` regression tests for the match rule, wired into
  `npm run verify` (which the publish workflow runs before npm).

### Hardened before release

- **A state file with a missing `active_buffer.file` no longer kills pi.** The
  Neovim client writes `file` as Lua `nil` for an unnamed buffer, so the key is
  *absent* from the JSON — not `null`. The first cut of the match rule tested
  `file !== null`, called `path.isAbsolute(undefined)`, and the throw surfaced as
  an unhandled rejection from the 1 s poll timer, which Node treats as fatal
  (`pi exiting due to uncaughtException`). Fixed twice over: every field the
  match rule reads is now type-checked, and the poll tick is wrapped so a future
  malformed payload cannot take the process down.
- **Neovim client writes explicit JSON `null`** for `active_buffer.file` /
  `language` / `selection` (`vim.NIL`), matching what the protocol documents and
  what the VS Code and Obsidian clients already did.
- `test/fixtures/nvim-unnamed-buffer.json` is a real capture of that payload
  (key absent), excluded from Biome formatting so it stays byte-faithful.

## [0.3.0] - 2026-09-09

The editor status moved into Starline's editor row, `/ide` gained a way out, and
the VS Code and Obsidian clients landed.

### Added

- **VS Code client** (`editors/vscode/`) — writes the same protocol v0.2 JSON
  (`app: "vscode"`, `process.pid`, workspace root as `cwd`, `workspace.name` as
  the `argv` fingerprint). Selection `selected_at` is stamped when the selection
  becomes non-empty; a restored-from-session selection reports `selected_at:
  null` (treated stale, per protocol).
- **Obsidian client** (`editors/obsidian/`) — same JSON (`app: "obsidian"`,
  vault root as `cwd`, vault name as `argv`, vault-relative `file`, CM6
  line/character offsets). Uses `EditorView.updateListener` to stamp
  `selected_at` on non-empty selections (Obsidian's `editor-change` only fires
  on content edits). Cleanup on quit goes through `Workspace.on("quit")` —
  `onunload` is not reliably called on OS quit.
- **Shared client module** (`editors/shared/protocol.ts`) — the editor-agnostic
  schema types + state-file I/O (state dir 0700, atomic tmp-then-rename write,
  removal), now that two editor clients exist. Keeps the two from drifting.
- **Disconnecting is discoverable.** When connected, `/ide` lists a
  `✕ Disconnect` row at the end of the picker, and `/ide ` + Tab completes
  `off`. `/ide off` still works exactly as before — this is only about finding
  it. Disconnecting suppresses auto-connect for the session; new sessions
  reconnect on their own.

### Changed

- **The status line is now an extension status, not a widget.**
  `in main.ts` / `5 lines selected in main.ts` is published through
  `ctx.ui.setStatus("pi-ide", …)` instead of a widget below the editor. Two
  reasons: widgets can only render above or below the editor, and pi-starline
  can place an extension status on the editor's bottom-right metadata row
  (`"extensionStatuses": { "placements": { "pi-ide": "editor" } }`).
  Without Starline the text shows up in Pi's built-in footer status line
  instead of taking a row of its own. No config or protocol change.
- Root `npm run verify` now also typechecks both editor clients; CI builds them.

### Fixed

- **`nvim .` no longer shows up as a bare `.`** in the `/ide` picker. Launch
  arguments that are paths are normalized against the editor's cwd for display:
  `.` and `./` become the directory name, `./src` becomes `src`, and an absolute
  path inside the cwd becomes relative. Flags and plain file names are
  untouched. Display-only — the injected context and the protocol are
  unchanged.

## [0.2.0] - 2026-09-03

Claude Code-style editor context with a real freshness model.

- **Auto-connect** to the single live Neovim instance for the cwd — no manual
  `/ide` needed. `/ide` still lists/picks when there are several, and shows each
  instance's launch args (e.g. `nvim pi/` vs `nvim pi-ide-context/`) so
  same-cwd instances are distinguishable.
- **Injection freshness**: lightweight file/cursor/buffer context is injected on
  every message; selection text only while fresh (within 60s of making it).
  Old selections no longer leak into unrelated prompts.
- **Pure-ASCII widget** — `5 lines selected in main.ts` / `in main.ts`, no Nerd
  Font glyphs. `/ide` picker rows are column-aligned.
- **`/ide off` truly disconnects** (no 1s resurrection). New sessions auto-connect.
- **Protocol v0.2** (`docs/protocol.md`): `app`, `argv`, `selection.selected_at`,
  1-based columns. State dir is created 0700.

**Breaking**

- Protocol schema changed (v0.1 → v0.2): adds fields and normalizes columns to
  1-based. Editor clients must write the new fields; the pi side reads whatever
  is present.
- Only the Neovim client is implemented. VS Code / Obsidian share the protocol
  but have no client yet.

## [0.1.1] - 2026-07-19

Initial release. Select text in Neovim, switch to pi — pi already knows the
file, cursor and selection. `/ide` command, widget, before_agent_start injection.
