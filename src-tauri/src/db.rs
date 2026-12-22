//! The single SQLite file that holds all user data.

use rusqlite::{Connection, OpenFlags, types::ValueRef};
use serde::Serialize;
use serde_json::{Map, Value as Json};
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

/// Runs a read-only statement. BLOB columns come back as null; binary data has its own commands.
pub fn query(conn: &Connection, sql: &str, params: &[Json]) -> Result<Vec<Row>, String> {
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
}

pub fn execute(conn: &Connection, sql: &str, params: &[Json]) -> Result<Executed, String> {
    let rows_affected = conn
        .execute(sql, rusqlite::params_from_iter(bind(params)?))
        .map_err(err)?;
    Ok(Executed {
        rows_affected,
        last_insert_id: conn.last_insert_rowid(),
    })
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

/// Writes a consistent copy of the whole database to `dest`, replacing any file there.
pub fn export(conn: &Connection, dest: &Path) -> Result<(), String> {
    if dest.exists() {
        std::fs::remove_file(dest).map_err(err)?;
    }
    let dest = dest.to_str().ok_or("the export path is not valid text")?;
    conn.execute("VACUUM INTO ?1", [dest]).map_err(err)?;
    Ok(())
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
        return Err("This data file is damaged and was not imported.".into());
    }
    Ok(())
}

/// Replaces the database at `db_path` with `src`, keeping a backup of the old one beside it.
/// On success `conn` points at the imported data and the backup path is returned.
/// On failure the old data is restored.
pub fn import(conn: &mut Connection, db_path: &Path, src: &Path) -> Result<PathBuf, String> {
    check_importable(src)?;

    let stamp: String = conn
        .query_row(
            "SELECT strftime('%Y%m%d-%H%M%S', 'now', 'localtime')",
            [],
            |r| r.get(0),
        )
        .map_err(err)?;
    let backup = db_path.with_file_name(format!("monkiness-backup-{stamp}.db"));
    export(conn, &backup)?;

    // Close the live connection before its file is overwritten.
    *conn = Connection::open_in_memory().map_err(err)?;

    let imported = std::fs::copy(src, db_path)
        .map_err(err)
        .and_then(|_| open(db_path));
    match imported {
        Ok(new_conn) => {
            *conn = new_conn;
            Ok(backup)
        }
        Err(e) => {
            std::fs::copy(&backup, db_path).map_err(err)?;
            *conn = open(db_path)?;
            Err(e)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn add_application(conn: &Connection, company: &str) -> i64 {
        execute(
            conn,
            "INSERT INTO applications (company, role) VALUES (?1, ?2)",
            &[json!(company), json!("Analyst")],
        )
        .unwrap()
        .last_insert_id
    }

    fn companies(conn: &Connection) -> Vec<Json> {
        query(conn, "SELECT company FROM applications ORDER BY id", &[])
            .unwrap()
            .into_iter()
            .map(|mut r| r.remove("company").unwrap())
            .collect()
    }

    #[test]
    fn a_new_file_is_migrated_to_the_latest_schema() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open(&dir.path().join("a.db")).unwrap();
        assert_eq!(schema_version(&conn).unwrap(), MIGRATIONS.len());
        let tables = query(
            &conn,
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

        let conn = open(&path).unwrap();
        assert_eq!(schema_version(&conn).unwrap(), MIGRATIONS.len());
        // What was there is kept, and an analysis no longer has to belong to an application.
        execute(
            &conn,
            "INSERT INTO analyses (kind, result_json) VALUES ('skills', '{}')",
            &[],
        )
        .unwrap();
        let kinds = query(&conn, "SELECT kind FROM analyses ORDER BY id", &[]).unwrap();
        assert_eq!(kinds[0]["kind"], json!("fit_llm"));
        assert_eq!(kinds[1]["kind"], json!("skills"));
        execute(
            &conn,
            "INSERT INTO interviews (application_id, content_json) VALUES (1, '{}')",
            &[],
        )
        .unwrap();
        // Deleting the application takes its own analyses and interviews with it, and only those.
        execute(&conn, "DELETE FROM applications", &[]).unwrap();
        let left = query(&conn, "SELECT kind FROM analyses", &[]).unwrap();
        assert_eq!(left.len(), 1);
        let interviews = query(&conn, "SELECT id FROM interviews", &[]).unwrap();
        assert!(interviews.is_empty());
    }

    #[test]
    fn reopening_keeps_data_and_does_not_migrate_twice() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.db");
        add_application(&open(&path).unwrap(), "Acme");
        assert_eq!(companies(&open(&path).unwrap()), vec![json!("Acme")]);
    }

    #[test]
    fn values_round_trip_through_parameters_and_rows() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open(&dir.path().join("a.db")).unwrap();
        let rows = query(
            &conn,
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
        let conn = open(&dir.path().join("a.db")).unwrap();
        let id = execute(
            &conn,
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
        let rows = query(&conn, "SELECT raw FROM documents", &[]).unwrap();
        assert_eq!(rows[0]["raw"], Json::Null);
        assert!(execute(&conn, "SELECT ?1", &[json!({"bytes": [256]})]).is_err());
    }

    #[test]
    fn query_refuses_statements_that_write() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open(&dir.path().join("a.db")).unwrap();
        assert!(query(&conn, "DELETE FROM applications", &[]).is_err());
    }

    #[test]
    fn deleting_an_application_removes_its_events() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open(&dir.path().join("a.db")).unwrap();
        let id = add_application(&conn, "Acme");
        execute(
            &conn,
            "INSERT INTO events (application_id, type, occurred_on) VALUES (?1, 'applied', '2030-01-07')",
            &[json!(id)],
        )
        .unwrap();
        execute(
            &conn,
            "DELETE FROM applications WHERE id = ?1",
            &[json!(id)],
        )
        .unwrap();
        let left = query(&conn, "SELECT count(*) AS n FROM events", &[]).unwrap();
        assert_eq!(left[0]["n"], json!(0));
    }

    #[test]
    fn export_then_import_moves_data_and_backs_up_what_it_replaces() {
        let dir = tempfile::tempdir().unwrap();
        let old_machine = open(&dir.path().join("old.db")).unwrap();
        add_application(&old_machine, "Acme");
        let exported = dir.path().join("export.db");
        export(&old_machine, &exported).unwrap();

        let new_path = dir.path().join("new.db");
        let mut new_machine = open(&new_path).unwrap();
        add_application(&new_machine, "Replaced Inc");

        let backup = import(&mut new_machine, &new_path, &exported).unwrap();

        assert_eq!(companies(&new_machine), vec![json!("Acme")]);
        assert_eq!(
            companies(&open(&backup).unwrap()),
            vec![json!("Replaced Inc")]
        );
    }

    #[test]
    fn import_rejects_other_files_and_leaves_data_untouched() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.db");
        let mut conn = open(&path).unwrap();
        add_application(&conn, "Acme");

        let other_sqlite = dir.path().join("other.db");
        Connection::open(&other_sqlite)
            .unwrap()
            .execute_batch("CREATE TABLE t (x)")
            .unwrap();
        let not_sqlite = dir.path().join("notes.txt");
        std::fs::write(&not_sqlite, "hello").unwrap();

        assert!(import(&mut conn, &path, &other_sqlite).is_err());
        assert!(import(&mut conn, &path, &not_sqlite).is_err());
        assert_eq!(companies(&conn), vec![json!("Acme")]);
    }
}
