# Monkiness

Monkey business: a desktop app for tracking a job search. Applications and their history, saved job descriptions, CV fit, and a feed of new openings.

Built on three rules:

- **Private.** All data stays in one file on your computer. No telemetry. The interface has no network access; anything that leaves the machine goes through a single gate that asks first.
- **Simple.** Few concepts, few dependencies, few settings.
- **Portable.** Export is one file; import it on another machine.

The full design is in [docs/PLAN.md](docs/PLAN.md).

## Status

Phase 2: applications can be tracked with their event history, a status worked out from those events, search, sorting and CSV export. An application can be started from the posting's link, which fills in what the page says once you have allowed its website. Each can hold its job description, pasted or fetched, and the CV version sent, with an offline check of which terms from the posting the CV contains. With a language model set up, a fit check compares the two requirement by requirement and gives each application a match score, and a skills view ranks what the postings keep asking for that the CV does not show. Mock interviews, in a view of their own, ask about the requirements you pick from a posting, at a difficulty you choose and with any notes you add for the interviewer; the app scores the closed questions itself and has the model comment on the open answers, one at a time or all at the end. Data can be exported and imported as one file. Further features arrive phase by phase as listed in the plan.

## How it works

Monkiness is two programs in one window. The **interface** (Svelte and TypeScript) draws the screens and does the thinking that needs no special rights; it has no network access. The **app shell** (Rust) is the only part that can touch the disk, the keychain or the network, and it does so on the interface's request, under rules the interface cannot change.

```mermaid
flowchart TB
  you(["You"])

  subgraph app["Your computer"]
    direction TB
    subgraph ui["Interface (no network)"]
      screens["Screens<br/>Applications, CV, Settings"]
      logic["Logic<br/>status rules, keyword match, tidy-up,<br/>fit-check prompt and answer checks"]
    end
    subgraph shell["App shell (Rust)"]
      dbx["Database access<br/>parameterised SQL only"]
      gate["Outbound gate<br/>the only code that opens a connection"]
      policy["Policy<br/>which model is approved"]
      filex["Export, import, save a file<br/>location chosen in a native dialog"]
    end
    subgraph disk["App-data folder"]
      data[("monkiness.db<br/>applications, events, postings,<br/>CV versions, analyses")]
      rules["policy.json<br/>outbound.log"]
    end
    keys[["System keychain<br/>API key"]]
  end

  model{{"The language model you approved<br/>a hosted provider, or one on this computer"}}

  you --> screens
  screens <--> logic
  logic -- "query, execute" --> dbx
  logic -- "ask the model" --> gate
  screens -- "export, import" --> filex
  dbx <--> data
  filex <--> data
  gate -- "checks" --> policy
  policy <--> rules
  gate -- "reads the key" --> keys
  gate -- "HTTPS, approved host only" --> model
  gate -- "records every request" --> rules
```

The only arrow that leaves your computer is the one from the outbound gate to the language model, and it exists only after you approve a model in a native dialog. With no model set up, the app makes no connections at all.

### What happens in a fit check

```mermaid
sequenceDiagram
  actor You
  participant UI as Interface
  participant Shell as App shell
  participant Model as Language model

  You->>UI: Run fit check
  UI->>You: Shows the exact text that would be sent
  You->>UI: Send
  UI->>Shell: The conversation (posting and CV text)
  Note over Shell: Is a model approved? Is its key in the keychain?
  Shell->>Model: HTTPS request, with address, model name and key added here
  Model-->>Shell: Answer as JSON
  Note over Shell: Appends the request to the outbound log
  Shell-->>UI: Answer
  Note over UI: Checks the answer's shape<br/>Verifies every quote against the CV<br/>Works out the coverage figure itself
  UI->>Shell: Saves the result in the database
  UI-->>You: Requirements, evidence, suggested changes
```

### Safeguards

| Risk | What stops it |
|---|---|
| The app sends your data somewhere without your knowing | The interface has no network access at all, by content security policy. Every request goes through one Rust module, only to a host you approved in a native dialog, and is written to a log you can read in Settings. |
| A script hidden in a pasted or fetched page runs inside the app | Pasted and fetched content is only ever shown as text. It is never rendered as HTML, and a lint rule forbids doing so. Scripts and `eval` are blocked by the same policy. |
| Pasted text changes a database query | Every query passes values as parameters; text is never spliced into SQL. |
| Text in a posting gives orders to the language model | The model is told to treat documents as data and has no tools, so it cannot act. Its answer is checked in code: the shape, every quote against your CV, and the score is computed by the app, not taken from the model. |
| The model invents experience you do not have | A requirement counts as met only if its quote really is in your CV. Suggestions that would need a new claim come back as questions to you. |
| The API key leaks | It is kept in the system keychain, never in the database, an export or this repository. Once saved, it is never given back to the interface, and it is only sent to the host it was entered for. |
| A request is quietly redirected to another server | The interface cannot choose the address or the model; the app shell uses only what you approved, and does not follow redirects. |
| Building or testing the app damages your data | Development builds use their own database, policy file and keychain entry. |
| Your data is lost or stuck on one machine | Export writes everything to one file; import validates it and backs up what it replaces. |

What these do not cover: anyone who can log in to your computer as you can open the database file, so disk encryption (FileVault, BitLocker) matters; and whatever you send to a hosted model is handled under that provider's terms, not this app's.

## Development

Requires Node 24 or later and a Rust toolchain. On macOS the Xcode command-line tools are enough.

```bash
npm install
npm run tauri dev      # run the app with live reload
npm run tauri build    # produce Monkiness.app and a .dmg
```

To open the apps from Spotlight or the Finder instead of the build folder, install them:

```bash
npm run apps
```

This builds both and copies them into `/Applications` as **Monkiness** (the real app) and **Monkiness Dev** (the development build, which keeps its own sample data). Run it again after a change, with both apps closed.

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
| `src-tauri/src/` | The Rust core: database, export and import, and the outbound gate (`policy.rs`, `egress.rs`), the only code that opens a network connection |
| `src-tauri/migrations/` | Numbered SQL files; the database records how many have been applied |
| `fixtures/` | Invented files used for testing, such as a made-up CV |
| `docs/PLAN.md` | Decisions, data model, phases |

## Where your data lives

`monkiness.db` in the app-data folder (`~/Library/Application Support/com.monkiness.desktop/` on macOS). Development builds use a separate `monkiness-dev.db` in the same folder, so building and testing never touch real data. Neither file is ever inside this repository, and the ignore rules reject databases, PDFs and environment files as a second guard.
