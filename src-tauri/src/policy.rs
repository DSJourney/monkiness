//! What the app is allowed to contact, and a record of every time it did.
//!
//! Both live in files beside the database, not in it: the interface can run SQL, so anything
//! in the database is something a compromised interface could rewrite. These files are only
//! ever written by the code in this crate, after the user has confirmed in a native dialog.

use reqwest::Url;
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// The language model the user has approved.
#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
pub struct Llm {
    /// An OpenAI-compatible API root, such as `https://api.mistral.ai/v1`.
    pub base_url: String,
    pub model: String,
    /// Whether an API key for it is in the credential store. Kept here so that showing
    /// Settings does not have to open the credential store.
    #[serde(default)]
    pub key_saved: bool,
}

#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Debug)]
pub struct Policy {
    #[serde(default)]
    pub llm: Option<Llm>,
}

/// One outbound request, as shown to the user in Settings.
#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
pub struct LogEntry {
    /// Seconds since 1970, UTC.
    pub at: u64,
    pub service: String,
    pub purpose: String,
    pub host: String,
    pub bytes_sent: usize,
    pub outcome: String,
}

pub struct Store {
    policy_path: PathBuf,
    log_path: PathBuf,
    policy: Mutex<Policy>,
}

impl Store {
    /// Development builds keep their own files, as they keep their own database.
    pub fn open(dir: &Path, development: bool) -> Self {
        let suffix = if development { "-dev" } else { "" };
        let policy_path = dir.join(format!("policy{suffix}.json"));
        let policy = std::fs::read_to_string(&policy_path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Store {
            policy_path,
            log_path: dir.join(format!("outbound{suffix}.log")),
            policy: Mutex::new(policy),
        }
    }

    pub fn get(&self) -> Policy {
        self.policy.lock().unwrap().clone()
    }

    pub fn update(&self, change: impl FnOnce(&mut Policy)) -> Result<(), String> {
        let mut policy = self.policy.lock().unwrap();
        let mut next = policy.clone();
        change(&mut next);
        let text = serde_json::to_string_pretty(&next).map_err(|e| e.to_string())?;
        // Written beside the real file and moved into place, so a crash cannot leave half a policy.
        let draft = self.policy_path.with_extension("json.new");
        std::fs::write(&draft, text).map_err(|e| e.to_string())?;
        std::fs::rename(&draft, &self.policy_path).map_err(|e| e.to_string())?;
        *policy = next;
        Ok(())
    }

    /// Appends to the log. A failure to log must not hide the request's own result.
    pub fn record(&self, entry: &LogEntry) {
        let Ok(line) = serde_json::to_string(entry) else {
            return;
        };
        if let Ok(mut file) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.log_path)
        {
            let _ = writeln!(file, "{line}");
        }
    }

    /// The most recent entries, newest first.
    pub fn recent(&self, limit: usize) -> Vec<LogEntry> {
        let text = std::fs::read_to_string(&self.log_path).unwrap_or_default();
        text.lines()
            .rev()
            .filter_map(|line| serde_json::from_str(line).ok())
            .take(limit)
            .collect()
    }
}

pub fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Whether a host is this computer itself. A model served from here sends nothing anywhere.
pub fn is_local(url: &Url) -> bool {
    match url.host() {
        Some(url::Host::Domain(name)) => name == "localhost",
        Some(url::Host::Ipv4(ip)) => ip.is_loopback(),
        Some(url::Host::Ipv6(ip)) => ip.is_loopback(),
        None => false,
    }
}

/// Checks an API root the user typed and returns the address requests will go to.
/// Anything not on this computer must use https, and the address may not carry a password.
pub fn chat_endpoint(base_url: &str) -> Result<Url, String> {
    let url = Url::parse(base_url.trim()).map_err(|_| {
        "That is not a complete address. It should look like https://api.example.com/v1".to_string()
    })?;
    if url.host().is_none() || !url.username().is_empty() || url.password().is_some() {
        return Err(
            "The address must name a host and must not contain a user name or password.".into(),
        );
    }
    let secure = url.scheme() == "https" || (url.scheme() == "http" && is_local(&url));
    if !secure {
        return Err(
            "The address must start with https:// unless the model runs on this computer.".into(),
        );
    }
    let root = url.as_str().trim_end_matches('/');
    Url::parse(&format!("{root}/chat/completions")).map_err(|e| e.to_string())
}

/// The host as shown to the user and written to the log, with a non-standard port.
pub fn host_of(url: &Url) -> String {
    match (url.host_str(), url.port()) {
        (Some(host), Some(port)) => format!("{host}:{port}"),
        (Some(host), None) => host.to_string(),
        _ => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_hosted_model_must_use_https() {
        assert_eq!(
            chat_endpoint("https://api.mistral.ai/v1").unwrap().as_str(),
            "https://api.mistral.ai/v1/chat/completions"
        );
        assert_eq!(
            chat_endpoint(" https://api.mistral.ai/v1/ ")
                .unwrap()
                .as_str(),
            "https://api.mistral.ai/v1/chat/completions"
        );
        assert!(chat_endpoint("http://api.mistral.ai/v1").is_err());
        assert!(chat_endpoint("ftp://api.mistral.ai/v1").is_err());
        assert!(chat_endpoint("api.mistral.ai/v1").is_err());
    }

    #[test]
    fn a_model_on_this_computer_may_use_plain_http() {
        for local in [
            "http://localhost:11434/v1",
            "http://127.0.0.1:11434/v1",
            "http://[::1]:11434/v1",
        ] {
            let url = chat_endpoint(local).unwrap();
            assert!(is_local(&url), "{local}");
        }
        // A name that merely starts with "localhost" is somebody else's server.
        assert!(chat_endpoint("http://localhost.example.com/v1").is_err());
        assert!(chat_endpoint("http://192.168.1.20:11434/v1").is_err());
    }

    #[test]
    fn an_address_may_not_carry_credentials() {
        assert!(chat_endpoint("https://user:secret@api.example.com/v1").is_err());
    }

    #[test]
    fn the_host_is_reported_with_its_port() {
        assert_eq!(
            host_of(&chat_endpoint("https://api.mistral.ai/v1").unwrap()),
            "api.mistral.ai"
        );
        assert_eq!(
            host_of(&chat_endpoint("http://localhost:11434/v1").unwrap()),
            "localhost:11434"
        );
    }

    #[test]
    fn the_policy_survives_a_restart_and_builds_do_not_share_it() {
        let dir = tempfile::tempdir().unwrap();
        let llm = Llm {
            base_url: "https://api.mistral.ai/v1".into(),
            model: "m".into(),
            key_saved: true,
        };
        Store::open(dir.path(), false)
            .update(|p| p.llm = Some(llm.clone()))
            .unwrap();

        assert_eq!(Store::open(dir.path(), false).get().llm, Some(llm));
        assert_eq!(Store::open(dir.path(), true).get(), Policy::default());
    }

    #[test]
    fn a_damaged_policy_file_means_nothing_is_allowed() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("policy.json"), "{ not json").unwrap();
        assert_eq!(Store::open(dir.path(), false).get(), Policy::default());
    }

    #[test]
    fn the_log_returns_the_newest_entries_first() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path(), false);
        for n in 1..=3 {
            store.record(&LogEntry {
                at: n,
                service: "llm".into(),
                purpose: "fit".into(),
                host: "api.mistral.ai".into(),
                bytes_sent: 10,
                outcome: "200".into(),
            });
        }
        let seen: Vec<u64> = store.recent(2).iter().map(|e| e.at).collect();
        assert_eq!(seen, vec![3, 2]);
    }
}
