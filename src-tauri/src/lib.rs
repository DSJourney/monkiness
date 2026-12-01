mod db;

use serde::Serialize;
use serde_json::Value as Json;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

struct Db {
    conn: Mutex<rusqlite::Connection>,
    path: PathBuf,
}

#[derive(Serialize)]
struct AppInfo {
    data_path: String,
    schema_version: usize,
    /// True for a development build, which keeps its own data and says so on screen.
    development: bool,
}

#[tauri::command]
fn app_info(db: State<Db>) -> Result<AppInfo, String> {
    Ok(AppInfo {
        data_path: db.path.display().to_string(),
        schema_version: db::schema_version(&db.conn.lock().unwrap())?,
        development: cfg!(debug_assertions),
    })
}

#[tauri::command]
fn db_query(db: State<Db>, sql: String, params: Vec<Json>) -> Result<Vec<db::Row>, String> {
    db::query(&db.conn.lock().unwrap(), &sql, &params)
}

#[tauri::command]
fn db_execute(db: State<Db>, sql: String, params: Vec<Json>) -> Result<db::Executed, String> {
    db::execute(&db.conn.lock().unwrap(), &sql, &params)
}

/// Asks where to save, then writes a copy of all data there. Returns the path, or None if cancelled.
/// The location comes from a native dialog, never from the webview.
#[tauri::command]
async fn export_data(app: AppHandle, db: State<'_, Db>) -> Result<Option<String>, String> {
    let Some(dest) = app
        .dialog()
        .file()
        .set_file_name("monkiness-export.db")
        .add_filter("Monkiness data", &["db"])
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let dest = dest.into_path().map_err(|e| e.to_string())?;
    db::export(&db.conn.lock().unwrap(), &dest)?;
    Ok(Some(dest.display().to_string()))
}

/// Asks where to save, then writes `contents` there as a text file. Returns the path, or None if cancelled.
#[tauri::command]
async fn save_text_file(
    app: AppHandle,
    suggested_name: String,
    contents: String,
) -> Result<Option<String>, String> {
    let Some(dest) = app
        .dialog()
        .file()
        .set_file_name(suggested_name)
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let dest = dest.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&dest, contents).map_err(|e| e.to_string())?;
    Ok(Some(dest.display().to_string()))
}

/// Asks where to save, then writes out the original file kept with a document.
#[tauri::command]
async fn save_document_file(
    app: AppHandle,
    db: State<'_, Db>,
    id: i64,
) -> Result<Option<String>, String> {
    let (name, contents) = db::document_file(&db.conn.lock().unwrap(), id)?;
    let Some(dest) = app.dialog().file().set_file_name(name).blocking_save_file() else {
        return Ok(None);
    };
    let dest = dest.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&dest, contents).map_err(|e| e.to_string())?;
    Ok(Some(dest.display().to_string()))
}

/// Asks for a file, confirms, then replaces all data with it. Returns the backup path, or None if cancelled.
#[tauri::command]
async fn import_data(app: AppHandle, db: State<'_, Db>) -> Result<Option<String>, String> {
    let Some(src) = app
        .dialog()
        .file()
        .add_filter("Monkiness data", &["db"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let confirmed = app
        .dialog()
        .message("This replaces everything currently in Monkiness with the contents of the chosen file. A backup of the current data is kept.")
        .title("Replace all data?")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Replace".into(),
            "Cancel".into(),
        ))
        .blocking_show();
    if !confirmed {
        return Ok(None);
    }
    let src = src.into_path().map_err(|e| e.to_string())?;
    let backup = db::import(&mut db.conn.lock().unwrap(), &db.path, &src)?;
    Ok(Some(backup.display().to_string()))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            // Development builds use their own file so they can never touch real data.
            let path = dir.join(if cfg!(debug_assertions) {
                "monkiness-dev.db"
            } else {
                "monkiness.db"
            });
            let conn = db::open(&path)?;
            if cfg!(debug_assertions)
                && let Some(window) = app.get_webview_window("main")
            {
                window.set_title("Monkiness (development)")?;
            }
            app.manage(Db {
                conn: Mutex::new(conn),
                path,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            db_query,
            db_execute,
            export_data,
            import_data,
            save_text_file,
            save_document_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running Monkiness");
}
