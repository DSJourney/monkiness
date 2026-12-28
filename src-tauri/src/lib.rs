mod db;
mod egress;
mod policy;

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
    db::query(&mut db.conn.lock().unwrap(), &sql, &params)
}

#[tauri::command]
fn db_execute(db: State<Db>, sql: String, params: Vec<Json>) -> Result<db::Executed, String> {
    db::execute(&mut db.conn.lock().unwrap(), &sql, &params)
}

/// Runs several statements as one change: all of them take effect, or none does.
#[tauri::command]
fn db_execute_all(
    db: State<Db>,
    statements: Vec<db::Statement>,
) -> Result<Vec<db::Executed>, String> {
    db::execute_all(&mut db.conn.lock().unwrap(), &statements)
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
    db::export(&db.conn.lock().unwrap(), &db.path, &dest)?;
    Ok(Some(dest.display().to_string()))
}

/// The approved language model, as Settings shows it. The key itself never comes back.
#[derive(Serialize)]
struct LlmStatus {
    base_url: String,
    model: String,
    host: String,
    /// Served from this computer, so the app itself sends nothing out.
    local: bool,
    key_saved: bool,
}

#[tauri::command]
fn llm_status(store: State<policy::Store>) -> Option<LlmStatus> {
    let llm = store.get().llm?;
    let url = policy::chat_endpoint(&llm.base_url).ok()?;
    Some(LlmStatus {
        host: policy::host_of(&url),
        local: policy::is_local(&url),
        base_url: llm.base_url,
        model: llm.model,
        key_saved: llm.key_saved,
    })
}

/// Sets which language model the app may use. Nothing changes unless the user confirms in a
/// native dialog that names the host, which the interface cannot answer for them.
#[tauri::command]
async fn llm_configure(
    app: AppHandle,
    store: State<'_, policy::Store>,
    egress: State<'_, egress::Egress>,
    base_url: String,
    model: String,
    key: Option<String>,
) -> Result<bool, String> {
    let url = policy::chat_endpoint(&base_url)?;
    let model = model.trim().to_string();
    if model.is_empty() {
        return Err("Enter the name of the model to use.".into());
    }
    let host = policy::host_of(&url);
    let message = if policy::is_local(&url) {
        format!(
            "Monkiness will send what you choose to analyse to the language model server on this computer at {host}, and nowhere else.\n\nIf that server passes requests on, for example to a model in the cloud, your data goes where it sends it."
        )
    } else {
        format!(
            "Monkiness will send what you choose to analyse (job descriptions, the text of your CV, company pages) to:\n\n{host}\n\nThat data leaves your computer. The provider handles it under its own terms and may keep it or use it, including to train its models."
        )
    };
    let allowed = app
        .dialog()
        .message(message)
        .title("Allow this language model?")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Allow".into(),
            "Cancel".into(),
        ))
        .blocking_show();
    if !allowed {
        return Ok(false);
    }

    let key = key.as_deref().map(str::trim).filter(|key| !key.is_empty());
    egress.adopt(&store, &base_url, &model, key)?;
    Ok(true)
}

/// Removes the approved model and its key. Taking permission away needs no confirmation.
#[tauri::command]
fn llm_forget(store: State<policy::Store>, egress: State<egress::Egress>) -> Result<(), String> {
    egress.abandon(&store)
}

#[tauri::command]
async fn llm_request(
    store: State<'_, policy::Store>,
    egress: State<'_, egress::Egress>,
    id: String,
    purpose: String,
    approved: egress::Approved,
    body: egress::Conversation,
) -> Result<Json, String> {
    egress.chat(&store, id, purpose, approved, body).await
}

#[tauri::command]
fn llm_cancel(egress: State<egress::Egress>, id: String) {
    egress.cancel(&id);
}

/// How many redirects a page fetch follows before giving up.
const MAX_HOPS: usize = 5;

/// Fetches a web page the user asked for. A website is contacted only once the user has
/// allowed it by name in a native dialog, which the interface cannot answer for them; a
/// redirect is checked as the first address was, and asks again if it leads to another site.
/// Returns None if the user says no.
#[tauri::command]
async fn page_fetch(
    app: AppHandle,
    store: State<'_, policy::Store>,
    egress: State<'_, egress::Egress>,
    url: String,
) -> Result<Option<egress::Page>, String> {
    let mut url = policy::page_address(&url)?;
    egress.pace()?;
    for _ in 0..MAX_HOPS {
        let site = policy::site_of(&url);
        if !store.get().sites.contains(&site) {
            let allowed = app
                .dialog()
                .message(format!(
                    "Monkiness will fetch the page you asked for from:\n\n{site}\n\nThe website sees the address of the page and your IP address, as it would if you opened it in a browser. No cookies and no sign-in are used.\n\nLater pages from this website are fetched without asking. You can withdraw this in Settings."
                ))
                .title("Allow this website?")
                .kind(MessageDialogKind::Warning)
                .buttons(MessageDialogButtons::OkCancelCustom(
                    "Allow".into(),
                    "Cancel".into(),
                ))
                .blocking_show();
            if !allowed {
                return Ok(None);
            }
            store.update(|policy| {
                policy.sites.push(site.clone());
                policy.sites.sort();
            })?;
        }
        match egress.page(&store, &url, "posting").await? {
            egress::Fetched::Page(page) => return Ok(Some(page)),
            egress::Fetched::Redirect(next) => url = policy::page_address(&next)?,
        }
    }
    Err("The website redirected too many times.".into())
}

/// The websites pages may be fetched from.
#[tauri::command]
fn page_sites(store: State<policy::Store>) -> Vec<String> {
    store.get().sites
}

/// Takes a website off that list. Taking permission away needs no confirmation.
#[tauri::command]
fn page_forget(store: State<policy::Store>, site: String) -> Result<(), String> {
    store.update(|policy| policy.sites.retain(|allowed| allowed != &site))
}

/// The most recent outbound requests, newest first.
#[tauri::command]
fn outbound_log(store: State<policy::Store>) -> Vec<policy::LogEntry> {
    store.recent(200)
}

/// Asks where to save, then writes `contents` there as a text file. Returns the path, or None if cancelled.
#[tauri::command]
async fn save_text_file(
    app: AppHandle,
    db: State<'_, Db>,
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
    db::save_file(&db.path, &dest, contents.as_ref())?;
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
    db::save_file(&db.path, &dest, contents.as_ref())?;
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

/// Whether an address is the app's own interface. The content policy stops the page from
/// fetching anything, but not from being sent to another address, data and all, so the
/// window is kept from ever going anywhere else.
fn is_own_page(url: &tauri::Url, development: bool) -> bool {
    match (url.scheme(), url.host_str(), url.port()) {
        ("tauri", Some("localhost"), None) => true,
        // The same address, as Windows spells it.
        ("http" | "https", Some("tauri.localhost"), None) => true,
        ("http", Some("localhost"), Some(1420)) => development,
        _ => url.as_str() == "about:blank",
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri::plugin::Builder::<tauri::Wry>::new("stay")
                .on_navigation(|_, url| is_own_page(url, tauri::is_dev()))
                .build(),
        )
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
            app.manage(policy::Store::open(&dir, cfg!(debug_assertions)));
            app.manage(egress::Egress::new(cfg!(debug_assertions))?);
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
            db_execute_all,
            export_data,
            import_data,
            save_text_file,
            save_document_file,
            llm_status,
            llm_configure,
            llm_forget,
            llm_request,
            llm_cancel,
            page_fetch,
            page_sites,
            page_forget,
            outbound_log
        ])
        .run(tauri::generate_context!())
        .expect("error while running Monkiness");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_window_stays_on_the_apps_own_page() {
        let own = |address: &str, dev| is_own_page(&tauri::Url::parse(address).unwrap(), dev);
        assert!(own("tauri://localhost/", false));
        assert!(own("http://tauri.localhost/index.html", false));
        assert!(own("http://localhost:1420/", true));
        for elsewhere in [
            "http://localhost:1420/",
            "https://example.com/?data=1",
            "https://tauri.localhost.example.com/",
            "http://localhost:11434/v1",
            "file:///etc/passwd",
            "data:text/html,hello",
        ] {
            assert!(!own(elsewhere, false), "{elsewhere}");
        }
    }
}
