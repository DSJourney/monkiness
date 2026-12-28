# Monkiness

Monkey business: a desktop app for tracking a job search. Applications and their history, saved job descriptions, CV fit, and a feed of new openings.

Built on three rules:

- **Private.** All data stays in one file on your computer. No telemetry. The interface has no network access; anything that leaves the machine goes through a single gate that asks first.
- **Simple.** Few concepts, few dependencies, few settings.
- **Portable.** Export is one file; import it on another machine.

The full design is in [docs/PLAN.md](docs/PLAN.md).

## Status

Phase 2: applications can be tracked with their event history, a status worked out from those events, search, sorting and CSV export. An application can be started from the posting's link, which fills in what the page says once you have allowed its website. Each can hold its job description, pasted or fetched, and the CV version sent, with an offline check of which terms from the posting the CV contains. With a language model set up, a fit check compares the two requirement by requirement and gives each application a match score, and a skills view ranks what the postings keep asking for that the CV does not show. Mock interviews, in a view of their own, ask about the requirements you pick from a posting, at a difficulty you choose and with any notes you add for the interviewer; the app scores the closed questions itself and has the model comment on the open answers, one at a time or all at the end. Data can be exported and imported as one file. Further features arrive phase by phase as listed in the plan.

### Planning an application

- **Today** shows follow-ups, earliest first, including future and undated tasks. Set a next action, a due date or both in the application. Mark done clears both fields and leaves the event history alone. Search and status filters still apply. The CSV includes these fields and your questions.
- **Does this job fit me?** saves your preferences across applications. Tick the ones to compare, save, then choose Compare with posting. Only those preference texts and the saved job description are included as user content. The app checks quotes, counts the results and flags changes to the inputs. Read the quotes before relying on the model’s interpretation. Deleting a preference leaves previous comparisons intact. You can delete each comparison separately.
- **Interview prep** brings the saved material together offline. Add your own questions in the application. Print opens the system print dialog for the entire sheet, including any notes, résumé and posting. Choose a trusted printer or save to a private location.

**Before trying this version**, export a copy with your current build. Opening the database upgrades it to version 4. Older builds cannot open the upgraded file. Preferences, selected items and comparisons travel with a full database export.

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
  site{{"The website of a posting you asked for<br/>once you have allowed that website"}}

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
  gate -- "HTTPS, allowed websites only" --> site
  gate -- "records every request" --> rules
```

Only the outbound gate opens connections, and only for two things, each of which you start yourself:

- **Asking the language model.** Goes to the one host you approved in a native dialog. A model at an address on this computer is asked directly; whether that server then passes your text on, as Ollama does for its cloud models, is up to its own settings and beyond what this app can see.
- **Fetching a posting from its link.** Goes to the website of that link. A native dialog asks before the first page from each website; later pages from it are fetched without asking, until you withdraw it in Settings. A website is allowed by its exact host name, except that `www.example.com` and `example.com` count as one. If a page redirects to another website, the app asks again before following.

With no model set up and no posting fetched, the app makes no connections at all.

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
  Note over Shell: Is this still the approved model? Is its key in the keychain?<br/>Can the request be logged?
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
| The app sends your data somewhere without your knowing | The interface has no network access at all, by content security policy. The window cannot be sent to another page either. Every request goes through one Rust module, only to a host you approved in a native dialog, and is written to a log, the latest 200 entries of which are shown in Settings. If the log cannot be written, nothing is sent. |
| A script hidden in a pasted or fetched page runs inside the app | Pasted and fetched content is only ever shown as text. It is never rendered as HTML, and a lint rule forbids doing so. Scripts and `eval` are blocked by the same policy. |
| Pasted text changes a database query | Every query passes values as parameters; text is never spliced into SQL. Statements from the interface can read and change rows only: the app shell refuses any that would alter the schema or touch another file. |
| Text in a posting gives orders to the language model | The model is told to treat documents as data and has no tools, so it cannot act. Its answer is checked in code: the shape, every quote against your CV, and the score is computed by the app, not taken from the model. |
| The model invents experience you do not have | A requirement counts as met only if its quote really is in your CV. Suggestions that would need a new claim come back as questions to you. |
| The API key leaks | It is kept in the system keychain, never in the database, an export or this repository. Once saved, it is never given back to the interface, and it is stored under the host it was entered for and only sent there. |
| A request is quietly redirected to another server | The interface cannot choose the address or the model; the app shell uses only what you approved, and does not follow a model's redirects. If the approved model changes while an answer is awaited, nothing more is sent. |
| Building or testing the app damages your data | Development builds use their own database, policy file and keychain entry. |
| Your data is lost or stuck on one machine | Export writes everything to one file, and replaces an earlier export only once the new one is complete. Import checks a copy first, backs up what it replaces, and only then swaps it in. |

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
