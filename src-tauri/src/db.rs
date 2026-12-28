//! The single SQLite file that holds all user data.

use rusqlite::hooks::{AuthAction, AuthContext, Authorization};
use rusqlite::{Connection, OpenFlags, types::ValueRef};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value as Json};
use std::collections::BTreeSet;
use std::fs::File;
use std::path::{Path, PathBuf};

/// Written into the file header so an import can tell a Monkiness database from any other
/// SQLite file. The bytes spell "MNKS".
const APPLICATION_ID: i64 = 0x4D4E_4B53;

/// Applied in order. The number already applied is stored in `PRAGMA user_version`.
const MIGRATIONS: &[&str] = &[
    include_str!("../migrations/0001_init.sql"),
    include_str!("../migrations/0002_shared_analyses.sql"),
    include_str!("../migrations/0003_interviews.sql"),
];

pub type Row = Map<String, Json>;

#[derive(Serialize)]
pub struct Executed {
    rows_affected: usize,
    last_insert_id: i64,
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

pub fn open(path: &Path) -> Result<Connection, String> {
    let mut conn = Connection::open(path).map_err(err)?;
    conn.pragma_update(None, "foreign_keys", true)
        .map_err(err)?;
    migrate(&mut conn)?;
    Ok(conn)
}

pub fn schema_version(conn: &Connection) -> Result<usize, String> {
    conn.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
        .map(|v| v as usize)
        .map_err(err)
}

fn migrate(conn: &mut Connection) -> Result<(), String> {
    let version = schema_version(conn)?;
    if version > MIGRATIONS.len() {
        return Err("This data file was made by a newer version of Monkiness.".into());
    }
    for (index, sql) in MIGRATIONS.iter().enumerate().skip(version) {
        let tx = conn.transaction().map_err(err)?;
        tx.execute_batch(sql).map_err(err)?;
        tx.pragma_update(None, "user_version", (index + 1) as i64)
            .map_err(err)?;
        tx.commit().map_err(err)?;
    }
    conn.pragma_update(None, "application_id", APPLICATION_ID)
        .map_err(err)
}

fn bind(params: &[Json]) -> Result<Vec<rusqlite::types::Value>, String> {
    use rusqlite::types::Value;
    params
        .iter()
        .map(|p| match p {
            Json::Null => Ok(Value::Null),
            Json::Bool(b) => Ok(Value::Integer(*b as i64)),
            Json::Number(n) => n
                .as_i64()
                .map(Value::Integer)
                .or_else(|| n.as_f64().map(Value::Real))
                .ok_or_else(|| format!("unsupported number: {n}")),
            Json::String(s) => Ok(Value::Text(s.clone())),
            // A file's contents arrive as {"bytes": [..]} and are stored as a BLOB.
            Json::Object(map) if map.len() == 1 && map.contains_key("bytes") => map["bytes"]
                .as_array()
                .and_then(|bytes| {
                    bytes
                        .iter()
                        .map(|b| b.as_u64().and_then(|n| u8::try_from(n).ok()))
                        .collect::<Option<Vec<u8>>>()
                })
                .map(Value::Blob)
                .ok_or_else(|| "bytes must be a list of numbers from 0 to 255".to_string()),
            other => Err(format!("unsupported parameter: {other}")),
        })
        .collect()
}

/// What a statement from the interface may do: read and change rows. Not the schema, not
/// settings of the connection, and above all not other files, which SQLite would otherwise
/// open or write through ATTACH and VACUUM INTO.
fn only_rows(context: AuthContext<'_>) -> Authorization {
    match context.action {
        AuthAction::Select
        | AuthAction::Read { .. }
        | AuthAction::Function { .. }
        | AuthAction::Recursive => Authorization::Allow,
        AuthAction::Insert { table_name }
        | AuthAction::Update { table_name, .. }
        | AuthAction::Delete { table_name }
            if !table_name.starts_with("sqlite_") =>
        {
            Authorization::Allow
        }
        _ => Authorization::Deny,
    }
}

/// Runs a statement the interface wrote, held to `only_rows`.
fn restricted<T>(
    conn: &mut Connection,
    work: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<T, String> {
    conn.authorizer(Some(only_rows)).map_err(err)?;
    let outcome = work(conn);
    conn.authorizer(None::<fn(AuthContext<'_>) -> Authorization>)
        .map_err(err)?;
    outcome
}

/// Runs a read-only statement. BLOB columns come back as null; binary data has its own commands.
pub fn query(conn: &mut Connection, sql: &str, params: &[Json]) -> Result<Vec<Row>, String> {
    restricted(conn, |conn| {
        let mut stmt = conn.prepare(sql).map_err(err)?;
        if !stmt.readonly() {
            return Err("query() only accepts statements that do not modify data".into());
        }
        let names: Vec<String> = stmt.column_names().map(str::to_string).collect();
        let rows = stmt
            .query_map(rusqlite::params_from_iter(bind(params)?), |row| {
                let mut out = Row::new();
                for (i, name) in names.iter().enumerate() {
                    let value = match row.get_ref(i)? {
                        ValueRef::Integer(n) => Json::from(n),
                        ValueRef::Real(f) => Json::from(f),
                        ValueRef::Text(t) => Json::from(String::from_utf8_lossy(t).into_owned()),
                        ValueRef::Null | ValueRef::Blob(_) => Json::Null,
                    };
                    out.insert(name.clone(), value);
                }
                Ok(out)
            })
            .map_err(err)?;
        rows.collect::<Result<_, _>>().map_err(err)
    })
}

pub fn execute(conn: &mut Connection, sql: &str, params: &[Json]) -> Result<Executed, String> {
    restricted(conn, |conn| {
        let rows_affected = conn
            .execute(sql, rusqlite::params_from_iter(bind(params)?))
            .map_err(err)?;
        Ok(Executed {
            rows_affected,
            last_insert_id: conn.last_insert_rowid(),
        })
    })
}

#[derive(Deserialize)]
pub struct Statement {
    sql: String,
    params: Vec<Json>,
}

/// Runs several statements as one change: all of them take effect, or none does.
pub fn execute_all(
    conn: &mut Connection,
    statements: &[Statement],
) -> Result<Vec<Executed>, String> {
    conn.execute_batch("BEGIN").map_err(err)?;
    let done = statements
        .iter()
        .map(|statement| execute(conn, &statement.sql, &statement.params))
        .collect::<Result<Vec<_>, _>>()
        .and_then(|done| {
            conn.execute_batch("COMMIT").map_err(err)?;
            Ok(done)
        });
    if done.is_err() {
        let _ = conn.execute_batch("ROLLBACK");
    }
    done
}

/// The original file kept with a document (a CV as it was imported), with a name to save it under.
pub fn document_file(conn: &Connection, id: i64) -> Result<(String, Vec<u8>), String> {
    let (title, mime, raw): (String, Option<String>, Option<Vec<u8>>) = conn
        .query_row(
            "SELECT title, mime, raw FROM documents WHERE id = ?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .map_err(err)?;
    let raw = raw.ok_or("This document has no original file.")?;
    let extension = match mime.as_deref() {
        Some("application/pdf") => ".pdf",
        _ => "",
    };
    let name = if title.to_lowercase().ends_with(extension) {
        title
    } else {
        format!("{title}{extension}")
    };
    Ok((name, raw))
}

/// A name beside `path` for a file that is not finished yet. Always the same one, so that
/// what a crash left behind is replaced the next time.
fn unfinished(path: &Path, what: &str) -> PathBuf {
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    path.with_file_name(format!(".{name}.{what}"))
}

fn remove_if_there(path: &Path) -> Result<(), String> {
    match std::fs::remove_file(path) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(err(e)),
        _ => Ok(()),
    }
}

/// Makes sure a finished file is really on the disk before anything relies on it.
fn flush(path: &Path) -> std::io::Result<()> {
    File::options().write(true).open(path)?.sync_all()
}

/// Copies the contents only: a read-only original must not make the copy read-only.
fn copy_contents(src: &Path, dest: &Path) -> std::io::Result<()> {
    std::io::copy(&mut File::open(src)?, &mut File::create(dest)?)?;
    flush(dest)
}

/// Moves a finished file to its place, replacing whatever is there in one step.
fn publish(finished: &Path, dest: &Path) -> std::io::Result<()> {
    flush(finished)?;
    if std::fs::rename(finished, dest).is_ok() {
        return Ok(());
    }
    // On another disk, where a file can only be copied: finished there first, then swapped in.
    let near = unfinished(dest, "partial");
    let moved = copy_contents(finished, &near).and_then(|()| std::fs::rename(&near, dest));
    if moved.is_err() {
        let _ = std::fs::remove_file(&near);
    }
    moved
}

/// Writes a consistent copy of the whole database to a file that does not exist yet.
fn snapshot(conn: &Connection, dest: &Path) -> Result<(), String> {
    let name = dest.to_str().ok_or("the export path is not valid text")?;
    conn.execute("VACUUM INTO ?1", [name]).map_err(err)?;
    flush(dest).map_err(err)
}

/// Refuses to replace a file in the folder the app keeps its own in: the data, its backups,
/// what the user has approved and the record of requests.
fn check_destination(db_path: &Path, dest: &Path) -> Result<(), String> {
    let folder = |path: &Path| path.canonicalize().ok()?.parent().map(Path::to_path_buf);
    match (folder(db_path), folder(dest)) {
        (Some(own), Some(chosen)) if own == chosen => Err(
            "That is one of the files Monkiness keeps for itself. Choose another folder.".into(),
        ),
        _ => Ok(()),
    }
}

/// Puts a file the user asked for at `dest`. `write` makes it under another name first, so
/// that a file already there is replaced only once the new one is complete.
fn save_as(
    db_path: &Path,
    dest: &Path,
    write: impl FnOnce(&Path) -> Result<(), String>,
) -> Result<(), String> {
    check_destination(db_path, dest)?;
    let staged = unfinished(db_path, "export");
    remove_if_there(&staged)?;
    let written = write(&staged).and_then(|()| publish(&staged, dest).map_err(err));
    let _ = remove_if_there(&staged);
    written
}

/// Writes a consistent copy of the whole database to `dest`, once it has been checked.
pub fn export(conn: &Connection, db_path: &Path, dest: &Path) -> Result<(), String> {
    save_as(db_path, dest, |staged| {
        snapshot(conn, staged).and_then(|()| check_importable(staged))
    })
}

/// Writes any other file the user asked to save.
pub fn save_file(db_path: &Path, dest: &Path, contents: &[u8]) -> Result<(), String> {
    save_as(db_path, dest, |staged| {
        std::fs::write(staged, contents).map_err(err)
    })
}

/// Confirms `src` is an intact Monkiness database this version can read.
fn check_importable(src: &Path) -> Result<(), String> {
    let not_ours = || "This file is not a Monkiness data file.".to_string();
    let conn = Connection::open_with_flags(src, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|_| not_ours())?;
    let app_id: i64 = conn
        .query_row("PRAGMA application_id", [], |r| r.get(0))
        .map_err(|_| not_ours())?;
    if app_id != APPLICATION_ID {
        return Err(not_ours());
    }
    let version = schema_version(&conn)?;
    if version == 0 || version > MIGRATIONS.len() {
        return Err("This data file was made by a newer version of Monkiness.".into());
    }
    let health: String = conn
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .map_err(err)?;
    if health != "ok" {
        return Err(DAMAGED.into());
    }
    Ok(())
}

const DAMAGED: &str = "This data file is damaged and was not imported.";

/// Every column of every table, as "table.column".
fn columns(conn: &Connection) -> Result<BTreeSet<String>, String> {
    conn.prepare(
        "SELECT t.name || '.' || c.name FROM sqlite_master t, pragma_table_info(t.name) c
         WHERE t.type = 'table'",
    )
    .and_then(|mut stmt| stmt.query_map([], |r| r.get(0))?.collect())
    .map_err(err)
}

/// Brings a copy of an import up to date and checks what the file's own health check does
/// not: that every column is there and that no record points at one that is missing.
fn prepare(staged: &Path) -> Result<(), String> {
    check_importable(staged)?;
    let conn = open(staged)?;
    let mut model = Connection::open_in_memory().map_err(err)?;
    migrate(&mut model)?;
    let dangling: i64 = conn
        .query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |r| {
            r.get(0)
        })
        .map_err(err)?;
    if dangling > 0 || !columns(&conn)?.is_superset(&columns(&model)?) {
        return Err(DAMAGED.into());
    }
    conn.close().map_err(|(_, e)| err(e))
}

/// A name for a backup made now, which no earlier backup has.
fn backup_path(conn: &Connection, db_path: &Path) -> Result<PathBuf, String> {
    let stamp: String = conn
        .query_row(
            "SELECT strftime('%Y%m%d-%H%M%S', 'now', 'localtime')",
            [],
            |r| r.get(0),
        )
        .map_err(err)?;
    let named =
        |suffix: String| db_path.with_file_name(format!("monkiness-backup-{stamp}{suffix}.db"));
    Ok(std::iter::once(named(String::new()))
        .chain((2..).map(|n| named(format!("-{n}"))))
        .find(|path| !path.exists())
        .expect("there is always a next number"))
}

/// Replaces the database at `db_path` with `src`, keeping a backup of the old one beside it.
/// The file is copied, brought up to date and checked first; only then is it swapped in.
/// On success `conn` points at the imported data and the backup path is returned.
/// On failure the old data is still, or again, in place.
pub fn import(conn: &mut Connection, db_path: &Path, src: &Path) -> Result<PathBuf, String> {
    let staged = unfinished(db_path, "import");
    let ready = copy_contents(src, &staged)
        .map_err(err)
        .and_then(|()| prepare(&staged))
        .and_then(|()| backup_path(conn, db_path))
        .and_then(|backup| snapshot(conn, &backup).map(|()| backup));
    let backup = match ready {
        Ok(backup) => backup,
        Err(e) => {
            let _ = remove_if_there(&staged);
            return Err(e);
        }
    };

    // Close the live connection before its file is replaced.
    *conn = Connection::open_in_memory().map_err(err)?;
    let (opened, result) = swap_in(&staged, db_path, &backup);
    if let Some(opened) = opened {
        *conn = opened;
    }
    result.map(|()| backup)
}

/// Puts the staged file in the place of the data, whose connection has been closed, and opens
/// it. If that fails the data is opened again: as it was if it has not been replaced yet, and
/// otherwise from a copy of the backup. No connection comes back only if all of that fails.
fn swap_in(
    staged: &Path,
    db_path: &Path,
    backup: &Path,
) -> (Option<Connection>, Result<(), String>) {
    let (reopened, reason) = match publish(staged, db_path) {
        Ok(()) => match open(db_path) {
            Ok(conn) => return (Some(conn), Ok(())),
            Err(reason) => {
                let again = copy_contents(backup, staged)
                    .and_then(|()| publish(staged, db_path))
                    .map_err(err)
                    .and_then(|()| open(db_path));
                (again, reason)
            }
        },
        // Nothing has been touched, so nothing needs to be put back.
        Err(reason) => (open(db_path), err(reason)),
    };
    let _ = remove_if_there(staged);
    match reopened {
        Ok(conn) => (Some(conn), Err(reason)),
        Err(again) => {
            let (safe, place) = (backup.display(), db_path.display());
            let told = format!(
                "{reason} Your data could not be opened again ({again}), but it is safe in {safe}. Quit Monkiness and put that file in the place of {place}."
            );
            (None, Err(told))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn add_application(conn: &mut Connection, company: &str) -> i64 {
        execute(
            conn,
            "INSERT INTO applications (company, role) VALUES (?1, ?2)",
            &[json!(company), json!("Analyst")],
        )
        .unwrap()
        .last_insert_id
    }

    fn companies(conn: &mut Connection) -> Vec<Json> {
        query(conn, "SELECT company FROM applications ORDER BY id", &[])
            .unwrap()
            .into_iter()
            .map(|mut r| r.remove("company").unwrap())
            .collect()
    }

    #[test]
    fn a_new_file_is_migrated_to_the_latest_schema() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open(&dir.path().join("a.db")).unwrap();
        assert_eq!(schema_version(&conn).unwrap(), MIGRATIONS.len());
        let tables = query(
            &mut conn,
            "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'",
            &[],
        )
        .unwrap();
        assert_eq!(tables[0]["n"], json!(9));
    }

    #[test]
    fn a_file_from_the_first_version_is_brought_up_to_date_with_its_analyses() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.db");
        {
            let old = Connection::open(&path).unwrap();
            old.execute_batch(MIGRATIONS[0]).unwrap();
            old.pragma_update(None, "user_version", 1).unwrap();
            old.execute_batch(
                "INSERT INTO applications (company, role) VALUES ('Acme', 'Analyst');
                 INSERT INTO analyses (application_id, kind, result_json) VALUES (1, 'fit_llm', '{}');",
            )
            .unwrap();
        }

        let mut conn = open(&path).unwrap();
        assert_eq!(schema_version(&conn).unwrap(), MIGRATIONS.len());
        // What was there is kept, and an analysis no longer has to belong to an application.
        execute(
            &mut conn,
            "INSERT INTO analyses (kind, result_json) VALUES ('skills', '{}')",
            &[],
        )
        .unwrap();
        let kinds = query(&mut conn, "SELECT kind FROM analyses ORDER BY id", &[]).unwrap();
        assert_eq!(kinds[0]["kind"], json!("fit_llm"));
        assert_eq!(kinds[1]["kind"], json!("skills"));
        execute(
            &mut conn,
            "INSERT INTO interviews (application_id, content_json) VALUES (1, '{}')",
            &[],
        )
        .unwrap();
        // Deleting the application takes its own analyses and interviews with it, and only those.
        execute(&mut conn, "DELETE FROM applications", &[]).unwrap();
        let left = query(&mut conn, "SELECT kind FROM analyses", &[]).unwrap();
        assert_eq!(left.len(), 1);
        let interviews = query(&mut conn, "SELECT id FROM interviews", &[]).unwrap();
        assert!(interviews.is_empty());
    }

    #[test]
    fn reopening_keeps_data_and_does_not_migrate_twice() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.db");
        add_application(&mut open(&path).unwrap(), "Acme");
        assert_eq!(companies(&mut open(&path).unwrap()), vec![json!("Acme")]);
    }

    #[test]
    fn values_round_trip_through_parameters_and_rows() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open(&dir.path().join("a.db")).unwrap();
        let rows = query(
            &mut conn,
            "SELECT ?1 AS i, ?2 AS f, ?3 AS t, ?4 AS n, ?5 AS b",
            &[
                json!(7),
                json!(1.5),
                json!("señor"),
                json!(null),
                json!(true),
            ],
        )
        .unwrap();
        assert_eq!(
            Json::Object(rows[0].clone()),
            json!({"i": 7, "f": 1.5, "t": "señor", "n": null, "b": 1})
        );
    }

    #[test]
    fn a_file_is_stored_and_read_back_byte_for_byte() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open(&dir.path().join("a.db")).unwrap();
        let id = execute(
            &mut conn,
            "INSERT INTO documents (kind, title, text, raw, mime) VALUES ('cv', 'My CV', 'text', ?1, 'application/pdf')",
            &[json!({"bytes": [37, 80, 68, 70, 0, 255]})],
        )
        .unwrap()
        .last_insert_id;

        assert_eq!(
            document_file(&conn, id).unwrap(),
            ("My CV.pdf".to_string(), vec![37, 80, 68, 70, 0, 255])
        );
        // A BLOB never travels through query(); it reads as null there.
        let rows = query(&mut conn, "SELECT raw FROM documents", &[]).unwrap();
        assert_eq!(rows[0]["raw"], Json::Null);
        assert!(execute(&mut conn, "SELECT ?1", &[json!({"bytes": [256]})]).is_err());
    }

    #[test]
    fn query_refuses_statements_that_write() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open(&dir.path().join("a.db")).unwrap();
        assert!(query(&mut conn, "DELETE FROM applications", &[]).is_err());
    }

    #[test]
    fn deleting_an_application_removes_its_events() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open(&dir.path().join("a.db")).unwrap();
        let id = add_application(&mut conn, "Acme");
        execute(
            &mut conn,
            "INSERT INTO events (application_id, type, occurred_on) VALUES (?1, 'applied', '2030-01-07')",
            &[json!(id)],
        )
        .unwrap();
        execute(
            &mut conn,
            "DELETE FROM applications WHERE id = ?1",
            &[json!(id)],
        )
        .unwrap();
        let left = query(&mut conn, "SELECT count(*) AS n FROM events", &[]).unwrap();
        assert_eq!(left[0]["n"], json!(0));
    }

    #[test]
    fn export_then_import_moves_data_and_backs_up_what_it_replaces() {
        let dir = tempfile::tempdir().unwrap();
        let mut old_machine = open(&dir.path().join("old.db")).unwrap();
        add_application(&mut old_machine, "Acme");
        let exported = dir.path().join("export.db");
        export(&old_machine, &dir.path().join("old.db"), &exported).unwrap();

        let new_path = dir.path().join("new.db");
        let mut new_machine = open(&new_path).unwrap();
        add_application(&mut new_machine, "Replaced Inc");

        let backup = import(&mut new_machine, &new_path, &exported).unwrap();

        assert_eq!(companies(&mut new_machine), vec![json!("Acme")]);
        assert_eq!(
            companies(&mut open(&backup).unwrap()),
            vec![json!("Replaced Inc")]
        );
    }

    #[test]
    fn import_rejects_other_files_and_leaves_data_untouched() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.db");
        let mut conn = open(&path).unwrap();
        add_application(&mut conn, "Acme");

        let other_sqlite = dir.path().join("other.db");
        Connection::open(&other_sqlite)
            .unwrap()
            .execute_batch("CREATE TABLE t (x)")
            .unwrap();
        let not_sqlite = dir.path().join("notes.txt");
        std::fs::write(&not_sqlite, "hello").unwrap();

        assert!(import(&mut conn, &path, &other_sqlite).is_err());
        assert!(import(&mut conn, &path, &not_sqlite).is_err());
        assert_eq!(companies(&mut conn), vec![json!("Acme")]);
    }

    fn files(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = std::fs::read_dir(dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn the_interface_can_change_rows_and_nothing_else() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.db");
        let mut conn = open(&path).unwrap();
        add_application(&mut conn, "Acme");
        let elsewhere = dir.path().join("elsewhere.db").display().to_string();
        for refused in [
            format!("ATTACH DATABASE '{elsewhere}' AS other"),
            format!("VACUUM INTO '{elsewhere}'"),
            "DROP TABLE applications".into(),
            "ALTER TABLE applications ADD COLUMN x".into(),
            "CREATE TABLE t (x)".into(),
            "CREATE TEMP TABLE t (x)".into(),
            "PRAGMA foreign_keys = OFF".into(),
            "PRAGMA user_version = 99".into(),
            "DELETE FROM sqlite_master".into(),
            "BEGIN".into(),
        ] {
            assert!(execute(&mut conn, &refused, &[]).is_err(), "{refused}");
            assert!(query(&mut conn, &refused, &[]).is_err(), "{refused}");
        }
        assert_eq!(files(dir.path()), vec!["a.db"]);
        assert_eq!(companies(&mut conn), vec![json!("Acme")]);
        // The app's own work is not held to that.
        export(&conn, &path, &dir.path().join("b.db")).unwrap();
    }

    #[test]
    fn the_less_usual_statements_of_the_interface_are_allowed() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open(&dir.path().join("a.db")).unwrap();
        let id = add_application(&mut conn, "Acme");
        // As in src/lib/analyses.ts: saved only if every application it is about is there.
        let save = "INSERT INTO analyses (application_id, kind, cv_id, model, result_json)
             SELECT ?1, ?2, ?3, ?4, ?5
             WHERE (SELECT count(*) FROM json_each(?6) s JOIN applications a
                      ON a.id = s.value ->> 'id' AND a.created_at = s.value ->> 'created_at')
                   = json_array_length(?6)";
        let row = query(&mut conn, "SELECT id, created_at FROM applications", &[]).unwrap();
        let mut saved = |about: Json| {
            let params = [
                json!(id),
                json!("fit_llm"),
                Json::Null,
                json!("m"),
                json!("{}"),
                json!(about.to_string()),
            ];
            execute(&mut conn, save, &params).unwrap().rows_affected
        };
        assert_eq!(saved(json!([row[0]])), 1);
        assert_eq!(saved(json!([row[0], {"id": 7, "created_at": "x"}])), 0);
        assert_eq!(saved(json!([{"id": id, "created_at": "x"}])), 0);

        let replace = "INSERT OR REPLACE INTO settings (key, value) VALUES ('theme', ?1)";
        for theme in ["dark", "light"] {
            execute(&mut conn, replace, &[json!(theme)]).unwrap();
        }
        // Deleting reaches the tables that point here.
        execute(&mut conn, "DELETE FROM applications", &[]).unwrap();
        let left = query(&mut conn, "SELECT id FROM analyses", &[]).unwrap();
        assert!(left.is_empty());
    }

    #[test]
    fn several_statements_take_effect_together_or_not_at_all() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open(&dir.path().join("a.db")).unwrap();
        let statement = |sql: &str| Statement {
            sql: sql.into(),
            params: vec![],
        };
        let add = "INSERT INTO applications (company, role) VALUES ('Acme', 'Analyst')";
        let event = |kind: &str| {
            format!(
                "INSERT INTO events (application_id, type, occurred_on)
                 VALUES ((SELECT max(id) FROM applications), '{kind}', '2030-01-07')"
            )
        };

        let broken = [statement(add), statement(&event("no such type"))];
        assert!(execute_all(&mut conn, &broken).is_err());
        assert!(companies(&mut conn).is_empty());

        let whole = [statement(add), statement(&event("applied"))];
        let done = execute_all(&mut conn, &whole).unwrap();
        let events = query(&mut conn, "SELECT application_id AS id FROM events", &[]).unwrap();
        assert_eq!(events[0]["id"], json!(done[0].last_insert_id));
    }

    #[test]
    fn an_export_that_fails_leaves_the_earlier_one_alone() {
        let dir = tempfile::tempdir().unwrap();
        let own = tempfile::tempdir().unwrap();
        let path = own.path().join("a.db");
        let mut conn = open(&path).unwrap();
        add_application(&mut conn, "Acme");
        let exported = dir.path().join("export.db");
        export(&conn, &path, &exported).unwrap();

        add_application(&mut conn, "Borealis");
        // SQLite refuses to write a copy while a transaction is open.
        conn.execute_batch("BEGIN").unwrap();
        assert!(export(&conn, &path, &exported).is_err());
        conn.execute_batch("COMMIT").unwrap();
        assert_eq!(
            companies(&mut open(&exported).unwrap()),
            vec![json!("Acme")]
        );

        export(&conn, &path, &exported).unwrap();
        assert_eq!(companies(&mut open(&exported).unwrap()).len(), 2);
        assert_eq!(files(dir.path()), vec!["export.db"]);
        assert_eq!(files(own.path()), vec!["a.db"]);
    }

    #[test]
    fn nothing_is_saved_over_the_files_of_the_app() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.db");
        let mut conn = open(&path).unwrap();
        add_application(&mut conn, "Acme");
        std::fs::create_dir(dir.path().join("sub")).unwrap();
        let log = dir.path().join("outbound.log");
        std::fs::write(&log, "kept").unwrap();
        for own in [path.clone(), dir.path().join("sub/../a.db"), log.clone()] {
            assert!(export(&conn, &path, &own).is_err());
            assert!(save_file(&path, &own, b"a,b").is_err());
        }
        assert_eq!(std::fs::read_to_string(&log).unwrap(), "kept");
        add_application(&mut conn, "Borealis");
        assert_eq!(companies(&mut open(&path).unwrap()).len(), 2);

        // Anywhere else, an earlier file is replaced.
        let table = dir.path().join("sub/table.csv");
        for text in ["a,b", "c"] {
            save_file(&path, &table, text.as_bytes()).unwrap();
            assert_eq!(std::fs::read_to_string(&table).unwrap(), text);
        }
        assert_eq!(files(dir.path()), vec!["a.db", "outbound.log", "sub"]);
    }

    #[test]
    fn an_import_that_fails_at_the_last_step_opens_the_old_data_again() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.db");
        let backup = dir.path().join("backup.db");
        let staged = dir.path().join("staged.db");
        let conn = open(&path).unwrap();
        conn.execute_batch("INSERT INTO applications (company, role) VALUES ('Acme', 'a')")
            .unwrap();
        snapshot(&conn, &backup).unwrap();
        conn.execute_batch("UPDATE applications SET role = 'only in the live file'")
            .unwrap();
        drop(conn);
        let role = |conn: &mut Connection| {
            query(conn, "SELECT role FROM applications", &[]).unwrap()[0]["role"].clone()
        };

        // Before anything is replaced: there is no staged file to move. The live file is
        // opened as it is, not overwritten with the backup.
        let (conn, result) = swap_in(&staged, &path, &backup);
        assert!(result.is_err());
        assert_eq!(role(&mut conn.unwrap()), json!("only in the live file"));

        // After: what was moved into place does not open. The backup takes its place.
        std::fs::write(&staged, "not a database").unwrap();
        let (conn, result) = swap_in(&staged, &path, &backup);
        assert!(result.is_err());
        assert_eq!(role(&mut conn.unwrap()), json!("a"));
        assert_eq!(files(dir.path()), vec!["a.db", "backup.db"]);

        // And the backup cannot be read either: the message says where it is.
        std::fs::write(&staged, "not a database").unwrap();
        let elsewhere = dir.path().join("gone.db");
        let (conn, result) = swap_in(&staged, &path, &elsewhere);
        assert!(conn.is_none());
        assert!(result.unwrap_err().contains("gone.db"));
    }

    #[test]
    fn an_import_with_missing_parts_is_refused_before_anything_is_replaced() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.db");
        let mut conn = open(&path).unwrap();
        add_application(&mut conn, "Acme");

        let damaged = |name: &str, sql: &str| {
            let file = dir.path().join(name);
            let other = open(&file).unwrap();
            other
                .execute_batch(&format!("PRAGMA foreign_keys = OFF; {sql}"))
                .unwrap();
            file
        };
        let dangling = damaged(
            "dangling.db",
            "INSERT INTO events (application_id, type, occurred_on) VALUES (9, 'applied', '2030-01-07')",
        );
        let short = damaged("short.db", "ALTER TABLE applications DROP COLUMN notes");
        for file in [&dangling, &short] {
            assert_eq!(import(&mut conn, &path, file).unwrap_err(), DAMAGED);
        }
        assert_eq!(companies(&mut conn), vec![json!("Acme")]);
        assert_eq!(files(dir.path()), vec!["a.db", "dangling.db", "short.db"]);
    }

    #[test]
    fn two_imports_in_one_second_keep_two_backups() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.db");
        let mut conn = open(&path).unwrap();
        let other = dir.path().join("other.db");
        add_application(&mut open(&other).unwrap(), "Borealis");
        let first = import(&mut conn, &path, &other).unwrap();
        let second = import(&mut conn, &path, &other).unwrap();
        assert_ne!(first, second);
        assert!(first.exists() && second.exists());
    }
}
