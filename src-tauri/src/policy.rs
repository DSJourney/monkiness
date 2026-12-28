//! What the app is allowed to contact, and a record of every time it did.
//!
//! Both live in files beside the database, not in it: the interface can run SQL, so anything
//! in the database is something a compromised interface could rewrite. These files are only
//! ever written by the code in this crate, after the user has confirmed in a native dialog.

use reqwest::Url;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::File;
use std::io::Write;
use std::net::IpAddr;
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
    /// The entry of the credential store that key is in, which names the host it was entered
    /// for. A policy from before keys were kept by host has them all under one name.
    #[serde(default = "shared_key_account")]
    pub key_account: String,
}

const KEY_ACCOUNT: &str = "language-model-api-key";

fn shared_key_account() -> String {
    KEY_ACCOUNT.into()
}

/// Where the key for a host is kept, so that one host's key can never be read for another.
pub fn key_account(host: &str) -> String {
    format!("{KEY_ACCOUNT}:{host}")
}

#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Debug)]
pub struct Policy {
    #[serde(default)]
    pub llm: Option<Llm>,
    /// The websites pages may be fetched from, each under the name `site_of` gives it.
    #[serde(default)]
    pub sites: Vec<String>,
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

/// What a request is logged with before it goes out. It stays that way if the app is closed
/// or the computer stops before the request has ended.
const NO_OUTCOME: &str = "Started. No result recorded";

/// A line of the log written before a request goes out.
#[derive(Serialize, Deserialize)]
struct Started {
    id: u64,
    #[serde(flatten)]
    entry: LogEntry,
}

/// A line written once that request has ended.
#[derive(Serialize, Deserialize)]
struct Ended {
    id: u64,
    outcome: String,
}

pub struct Store {
    policy_path: PathBuf,
    log_path: PathBuf,
    policy: Mutex<Policy>,
    open_log: fn(&Path) -> std::io::Result<File>,
}

fn open_to_append(path: &Path) -> std::io::Result<File> {
    File::options().create(true).append(true).open(path)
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
            open_log: open_to_append,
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

    /// Adds one line to the log, in a single write so that lines cannot mix.
    fn append(&self, line: &impl Serialize) -> std::io::Result<()> {
        let line = serde_json::to_string(line)?;
        (self.open_log)(&self.log_path)?.write_all(format!("{line}\n").as_bytes())
    }

    /// Writes down a request that is about to go out, and returns what `end` needs to add how
    /// it ended. If this fails, the request must not be sent.
    pub fn begin(
        &self,
        service: &str,
        purpose: &str,
        host: &str,
        bytes_sent: usize,
    ) -> Result<u64, String> {
        // The time to the nanosecond: no two requests share it.
        let id = since_1970().as_nanos() as u64;
        let entry = LogEntry {
            at: now(),
            service: service.into(),
            purpose: purpose.into(),
            host: host.into(),
            bytes_sent,
            outcome: NO_OUTCOME.into(),
        };
        self.append(&Started { id, entry })
            .map(|()| id)
            .map_err(|e| {
                format!(
                    "The record of outbound requests cannot be written, so nothing was sent: {e}"
                )
            })
    }

    /// Adds how a request ended. A failure to log that must not hide the request's own
    /// result; the request itself is in the log already.
    pub fn end(&self, id: u64, outcome: String) {
        let _ = self.append(&Ended { id, outcome });
    }

    /// The most recent entries, newest first.
    pub fn recent(&self, limit: usize) -> Vec<LogEntry> {
        let text = std::fs::read_to_string(&self.log_path).unwrap_or_default();
        // Read backwards, so how a request ended is known before the request itself comes up.
        let mut ended = HashMap::new();
        text.lines()
            .rev()
            .filter_map(|line| {
                if let Ok(Started { id, mut entry }) = serde_json::from_str(line) {
                    entry.outcome = ended.remove(&id).unwrap_or(entry.outcome);
                    return Some(entry);
                }
                if let Ok(Ended { id, outcome }) = serde_json::from_str(line) {
                    ended.insert(id, outcome);
                    return None;
                }
                // Earlier builds wrote one line, once the request had ended.
                serde_json::from_str(line).ok()
            })
            .take(limit)
            .collect()
    }

    /// Makes every write to the log fail although it can be opened, as on a full disk.
    #[cfg(test)]
    pub fn fill_log(&mut self) {
        File::create(&self.log_path).unwrap();
        self.open_log = |path| File::open(path);
    }
}

fn since_1970() -> std::time::Duration {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
}

pub fn now() -> u64 {
    since_1970().as_secs()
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

/// Whether an address is out on the internet, not this computer or the network around it.
/// A page fetch may only go to such an address, whatever name led there.
pub fn is_public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            let [first, second, ..] = ip.octets();
            let reserved = first == 0
                || first >= 240
                // Shared by internet providers between their own customers.
                || (first == 100 && (64..128).contains(&second));
            !(reserved
                || ip.is_private()
                || ip.is_loopback()
                || ip.is_link_local()
                || ip.is_multicast()
                || ip.is_documentation())
        }
        IpAddr::V6(ip) => match ip.to_ipv4_mapped() {
            Some(inner) => is_public(IpAddr::V4(inner)),
            None => {
                let first = ip.segments()[0];
                let local_network = first & 0xfe00 == 0xfc00 || first & 0xffc0 == 0xfe80;
                !(local_network || ip.is_loopback() || ip.is_unspecified() || ip.is_multicast())
            }
        },
    }
}

/// Checks the address of a web page to fetch: https, a named host on the internet, and no
/// user name or password. A name is checked again when it is looked up (see `egress`).
pub fn page_address(address: &str) -> Result<Url, String> {
    let url = Url::parse(address.trim()).map_err(|_| {
        "That is not a complete address. It should look like https://example.com/jobs/123"
            .to_string()
    })?;
    if url.scheme() != "https" {
        return Err("Only pages whose address starts with https:// can be fetched.".into());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("The address must not contain a user name or password.".into());
    }
    let public = match url.host() {
        Some(url::Host::Domain(_)) => !is_local(&url),
        Some(url::Host::Ipv4(ip)) => is_public(IpAddr::V4(ip)),
        Some(url::Host::Ipv6(ip)) => is_public(IpAddr::V6(ip)),
        None => false,
    };
    if !public {
        return Err("Pages on this computer or your local network are not fetched.".into());
    }
    Ok(url)
}

/// The name a website is allowed under and shown as: its host without a leading "www.",
/// which is the same site to its owner and its visitors, and with a non-standard port.
pub fn site_of(url: &Url) -> String {
    let host = host_of(url);
    host.strip_prefix("www.").unwrap_or(&host).to_string()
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
    fn only_public_https_pages_may_be_fetched() {
        assert!(page_address(" https://careers.example.com/jobs/123?ref=x ").is_ok());
        for refused in [
            "http://careers.example.com/jobs/123",
            "file:///etc/passwd",
            "careers.example.com/jobs/123",
            "https://user:secret@example.com/",
            "https://localhost/admin",
            "https://127.0.0.1/",
            "https://192.168.1.1/",
            "https://10.0.0.8:8443/",
            "https://169.254.169.254/latest/meta-data",
            "https://[::1]/",
            "https://[fd00::1]/",
            "https://[::ffff:192.168.1.1]/",
        ] {
            assert!(page_address(refused).is_err(), "{refused}");
        }
        assert!(page_address("https://93.184.215.14/").is_ok());
    }

    #[test]
    fn addresses_around_this_computer_are_not_public() {
        for local in [
            "0.0.0.0",
            "100.64.0.1",
            "172.16.5.4",
            "224.0.0.1",
            "255.255.255.255",
            "fe80::1",
        ] {
            assert!(!is_public(local.parse().unwrap()), "{local}");
        }
        for public in ["1.1.1.1", "100.128.0.1", "2606:4700::1111"] {
            assert!(is_public(public.parse().unwrap()), "{public}");
        }
    }

    #[test]
    fn a_website_is_named_without_www() {
        let named = |address| site_of(&page_address(address).unwrap());
        assert_eq!(named("https://www.example.com/jobs"), "example.com");
        assert_eq!(named("https://jobs.example.com/1"), "jobs.example.com");
        assert_eq!(named("https://www.example.com:8443/"), "example.com:8443");
    }

    #[test]
    fn the_policy_survives_a_restart_and_builds_do_not_share_it() {
        let dir = tempfile::tempdir().unwrap();
        let llm = Llm {
            base_url: "https://api.mistral.ai/v1".into(),
            model: "m".into(),
            key_saved: true,
            key_account: key_account("api.mistral.ai"),
        };
        Store::open(dir.path(), false)
            .update(|p| {
                p.llm = Some(llm.clone());
                p.sites.push("example.com".into());
            })
            .unwrap();

        let reopened = Store::open(dir.path(), false).get();
        assert_eq!(reopened.llm, Some(llm));
        assert_eq!(reopened.sites, vec!["example.com"]);
        assert_eq!(Store::open(dir.path(), true).get(), Policy::default());
    }

    #[test]
    fn a_policy_from_before_keys_were_kept_by_host_still_finds_its_key() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(
            dir.path().join("policy.json"),
            r#"{"llm":{"base_url":"https://api.mistral.ai/v1","model":"m","key_saved":true}}"#,
        )
        .unwrap();
        let llm = Store::open(dir.path(), false).get().llm.unwrap();
        assert!(llm.key_saved);
        assert_eq!(llm.key_account, "language-model-api-key");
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
        for bytes in 1..=3 {
            let id = store.begin("llm", "fit", "api.mistral.ai", bytes).unwrap();
            store.end(id, "ok".into());
        }
        let seen: Vec<usize> = store.recent(2).iter().map(|e| e.bytes_sent).collect();
        assert_eq!(seen, vec![3, 2]);
    }

    #[test]
    fn a_request_is_in_the_log_before_and_after_it_has_ended() {
        let dir = tempfile::tempdir().unwrap();
        // A line as earlier builds wrote it, and one cut short.
        let old =
            r#"{"at":1,"service":"llm","purpose":"fit","host":"h","bytes_sent":9,"outcome":"ok"}"#;
        std::fs::write(
            dir.path().join("outbound.log"),
            format!("{old}\n{{\"at\":2,\n"),
        )
        .unwrap();
        let store = Store::open(dir.path(), false);
        let first = store.begin("llm", "fit", "h", 1).unwrap();
        let second = store.begin("page", "posting", "h", 2).unwrap();
        // Two requests at once, the later one ending first; then the app is closed.
        store.end(second, "redirected".into());
        let outcomes = |store: &Store| -> Vec<String> {
            store.recent(10).into_iter().map(|e| e.outcome).collect()
        };
        let reopened = Store::open(dir.path(), false);
        assert_eq!(outcomes(&reopened), vec!["redirected", NO_OUTCOME, "ok"]);
        store.end(first, "Cancelled.".into());
        assert_eq!(outcomes(&store), vec!["redirected", "Cancelled.", "ok"]);
    }
}
