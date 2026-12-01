# Monkiness

Monkey business: a desktop app for tracking a job search. Applications and their history, saved job descriptions, CV fit, and a feed of new openings.

Built on three rules:

- **Private.** All data stays in one file on your computer. No telemetry. The interface has no network access; anything that leaves the machine goes through a single gate that asks first.
- **Simple.** Few concepts, few dependencies, few settings.
- **Portable.** Export is one file; import it on another machine.

The full design is in [docs/PLAN.md](docs/PLAN.md).

## Status

Phase 2: applications can be tracked with their event history, a status worked out from those events, search, sorting and CSV export. Each can hold its job description and the CV version sent, with an offline check of which terms from the posting the CV contains. Data can be exported and imported as one file. Further features arrive phase by phase as listed in the plan.

## Development

Requires Node 24 or later and a Rust toolchain. On macOS the Xcode command-line tools are enough.

```bash
npm install
npm run tauri dev      # run the app with live reload
npm run tauri build    # produce Monkiness.app and a .dmg
```

To look at the interface in a browser with canned data and no desktop shell, run `npm run dev` and open `http://localhost:1420/preview.html`. Nothing is saved there.

Checks, the same ones CI runs:

```bash
npm run check && npm run lint && npm test
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

## Layout

| Path | What it holds |
|---|---|
| `src/lib/` | Domain logic with its tests: status rules, data access, table filtering, CSV, interface text |
| `src/views/` | The screens (Svelte) |
| `src-tauri/src/` | The thin Rust core: database, export and import, and later the network gate |
| `src-tauri/migrations/` | Numbered SQL files; the database records how many have been applied |
| `fixtures/` | Invented files used for testing, such as a made-up CV |
| `docs/PLAN.md` | Decisions, data model, phases |

## Where your data lives

`monkiness.db` in the app-data folder (`~/Library/Application Support/com.monkiness.desktop/` on macOS). Development builds use a separate `monkiness-dev.db` in the same folder, so building and testing never touch real data. Neither file is ever inside this repository, and the ignore rules reject databases, PDFs and environment files as a second guard.
