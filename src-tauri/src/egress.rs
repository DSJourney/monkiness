//! The only code in the app that talks to the network. The interface has no network access
//! of its own; every request it wants goes through here, where it is checked against the
//! policy the user approved, sent, and written to the log.

use crate::policy::{self, Llm, Store};
use reqwest::Url;
use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use serde::{Deserialize, Serialize};
use serde_json::Value as Json;
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tokio::sync::oneshot;

/// A hosted model answers within this, or the request is given up.
const HOSTED_TIMEOUT: Duration = Duration::from_secs(120);
/// A model running on a laptop can be slow.
const LOCAL_TIMEOUT: Duration = Duration::from_secs(600);

/// An answer larger than this is not one the interface asked for.
const MAX_ANSWER: usize = 8 * 1024 * 1024;

/// A web page answers within this, or the fetch is given up.
const PAGE_TIMEOUT: Duration = Duration::from_secs(20);
/// A page larger than this is not a job posting.
const MAX_PAGE: usize = 3 * 1024 * 1024;
/// The least time between two page fetches, so that no website is asked in quick succession.
const PAGE_INTERVAL: Duration = Duration::from_secs(2);

/// Headers by which Amazon's and Cloudflare's protection services mark such a test.
const CHALLENGE_HEADERS: [&str; 2] = ["x-amzn-waf-action", "cf-mitigated"];
const CHALLENGED: &str = "This website checks that each visitor is a person using a browser before it shows a page, and the app does not try to get past that. Open the posting in your browser, copy it, and paste it here.";

const LOCAL_ADDRESS: &str = "Pages on this computer or your local network are not fetched.";

/// Looks names up for page fetches and refuses any that lead to this computer or the
/// network around it, so that a public-looking name cannot be used to reach a private one.
struct PublicOnly;

impl Resolve for PublicOnly {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let found: Vec<SocketAddr> =
                tokio::net::lookup_host((name.as_str(), 0)).await?.collect();
            if found.iter().any(|address| !policy::is_public(address.ip())) {
                return Err(LOCAL_ADDRESS.into());
            }
            Ok(Box::new(found.into_iter()) as Addrs)
        })
    }
}

/// A fetched web page: where it was found and its markup, for the interface to read.
#[derive(Serialize, Debug)]
pub struct Page {
    pub url: String,
    pub html: String,
}

#[derive(Debug)]
pub enum Fetched {
    Page(Page),
    /// The website points elsewhere. Not followed here: the caller checks the new address
    /// as it checked the first.
    Redirect(String),
}

/// What a refusal from a website most likely means, in plain words.
fn explain_page(status: reqwest::StatusCode) -> &'static str {
    match status.as_u16() {
        401 | 403 => "The website will not show this page to a visitor who is not signed in.",
        404 | 410 => "The website says this page does not exist any more.",
        429 | 999 => "The website is limiting automated visits. Try again later.",
        500..=599 => "The website is having trouble. Try again later.",
        _ => "The website refused the request.",
    }
}

/// The first cause of a failed request, which says more than the library's summary of it.
fn root_cause(error: &dyn std::error::Error) -> String {
    let mut cause = error;
    while let Some(deeper) = cause.source() {
        cause = deeper;
    }
    cause.to_string()
}

/// Where API keys are kept: the operating system's credential store, or a stand-in in tests.
pub trait Keys: Send + Sync {
    fn save(&self, account: &str, key: &str) -> Result<(), String>;
    fn read(&self, account: &str) -> Result<Option<String>, String>;
    fn forget(&self, account: &str) -> Result<(), String>;
}

struct Keychain {
    service: &'static str,
}

impl Keychain {
    fn entry(&self, account: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new(self.service, account).map_err(|e| e.to_string())
    }
}

impl Keys for Keychain {
    fn save(&self, account: &str, key: &str) -> Result<(), String> {
        self.entry(account)?
            .set_password(key)
            .map_err(|e| e.to_string())
    }

    fn read(&self, account: &str) -> Result<Option<String>, String> {
        match self.entry(account)?.get_password() {
            Ok(key) => Ok(Some(key)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    fn forget(&self, account: &str) -> Result<(), String> {
        match self.entry(account)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

/// The model the user was told a conversation would go to. It is sent there or nowhere.
#[derive(Deserialize)]
pub struct Approved {
    base_url: String,
    model: String,
}

/// What the interface may put in a request. Anything else it adds is dropped.
#[derive(Serialize, Deserialize)]
pub struct Conversation {
    messages: Vec<Message>,
    #[serde(skip_serializing_if = "Option::is_none")]
    response_format: Option<Json>,
    #[serde(skip_serializing_if = "Option::is_none")]
    temperature: Option<f64>,
}

#[derive(Serialize, Deserialize)]
struct Message {
    role: String,
    content: String,
}

#[derive(Serialize)]
struct Payload<'a> {
    model: &'a str,
    #[serde(flatten)]
    conversation: &'a Conversation,
}

/// Why a request to a model failed: what the user is told, and what the log keeps. They
/// differ where the service's own words come in, which may repeat what it was sent.
struct Failure {
    told: String,
    logged: String,
}

impl From<&str> for Failure {
    fn from(reason: &str) -> Self {
        Failure {
            told: reason.into(),
            logged: reason.into(),
        }
    }
}

impl From<reqwest::Error> for Failure {
    fn from(error: reqwest::Error) -> Self {
        if error.is_timeout() {
            return "The model took too long to answer.".into();
        }
        Failure {
            told: format!(
                "The model service could not be reached: {}",
                root_cause(&error)
            ),
            logged: "The model service could not be reached.".into(),
        }
    }
}

/// What a refusal from the model service most likely means, in plain words.
fn explain(status: reqwest::StatusCode) -> &'static str {
    match status.as_u16() {
        401 | 403 => "The service did not accept the API key. Check it in Settings.",
        402 => "The provider says this account has no billing set up, so it will not answer yet.",
        404 => "The service does not know this address or model name. Check both in Settings.",
        429 => "The service is limiting how often you can ask. Wait a little and try again.",
        500..=599 => "The model service is having trouble. Try again later.",
        _ => "The model service refused the request.",
    }
}

pub struct Egress {
    client: reqwest::Client,
    /// For web pages: https only, and only to addresses out on the internet.
    pages: reqwest::Client,
    last_page: Mutex<Option<Instant>>,
    /// Requests in flight, by the id the interface gave them, so each can be cancelled.
    running: Mutex<HashMap<String, oneshot::Sender<()>>>,
    keys: Box<dyn Keys>,
}

impl Egress {
    pub fn new(development: bool) -> Result<Self, String> {
        let builder = || {
            reqwest::Client::builder()
                // A redirect could lead to a host the user never approved.
                .redirect(reqwest::redirect::Policy::none())
                .user_agent(concat!("Monkiness/", env!("CARGO_PKG_VERSION")))
        };
        let client = builder().build().map_err(|e| e.to_string())?;
        let pages = builder()
            .https_only(true)
            .dns_resolver(PublicOnly)
            .build()
            .map_err(|e| e.to_string())?;
        Ok(Egress {
            client,
            pages,
            last_page: Mutex::new(None),
            running: Mutex::new(HashMap::new()),
            keys: Box::new(Keychain {
                service: if development {
                    "com.monkiness.desktop.dev"
                } else {
                    "com.monkiness.desktop"
                },
            }),
        })
    }

    /// Makes a model the approved one, once the user has said yes to its host. A key is kept
    /// under the name of the host it was entered for, and the policy says which entry is in
    /// use, so a failure at any step leaves the old model with the old key.
    pub fn adopt(
        &self,
        store: &Store,
        base_url: &str,
        model: &str,
        key: Option<&str>,
    ) -> Result<(), String> {
        let host = policy::host_of(&policy::chat_endpoint(base_url)?);
        let previous = store.get().llm;
        let same_host = previous.as_ref().filter(|llm| {
            policy::chat_endpoint(&llm.base_url).is_ok_and(|url| policy::host_of(&url) == host)
        });
        let own_account = policy::key_account(&host);
        let (key_saved, key_account) = match (key, same_host) {
            (Some(key), _) => {
                // Beside the key in use, never over it: that one is still needed if the
                // change fails.
                let account = match same_host {
                    Some(llm) if llm.key_account == own_account => format!("{own_account}:2"),
                    _ => own_account,
                };
                self.keys.save(&account, key)?;
                (true, account)
            }
            (None, Some(llm)) => (llm.key_saved, llm.key_account.clone()),
            // A key is only ever sent to the host it was entered for.
            (None, None) => (false, own_account),
        };
        let retired = previous
            .as_ref()
            .filter(|llm| llm.key_saved && llm.key_account != key_account);
        let updated = store.update(|policy| {
            policy.llm = Some(Llm {
                base_url: base_url.trim().to_string(),
                model: model.to_string(),
                key_saved,
                key_account: key_account.clone(),
            })
        });
        // Whichever key is no longer pointed at goes. One that cannot be removed is still
        // only ever read for its own host.
        if updated.is_ok() {
            if let Some(llm) = retired {
                let _ = self.keys.forget(&llm.key_account);
            }
        } else if key.is_some() {
            let _ = self.keys.forget(&key_account);
        }
        updated
    }

    /// Withdraws the approved model and removes its key.
    pub fn abandon(&self, store: &Store) -> Result<(), String> {
        if let Some(llm) = store.get().llm {
            self.keys.forget(&llm.key_account)?;
        }
        store.update(|policy| policy.llm = None)
    }

    pub fn cancel(&self, id: &str) {
        if let Some(stop) = self.running.lock().unwrap().remove(id) {
            let _ = stop.send(());
        }
    }

    /// Refuses a page fetch that follows another too closely.
    pub fn pace(&self) -> Result<(), String> {
        let mut last = self.last_page.lock().unwrap();
        if last.is_some_and(|at| at.elapsed() < PAGE_INTERVAL) {
            return Err("Wait a moment before fetching another page.".into());
        }
        *last = Some(Instant::now());
        Ok(())
    }

    /// Fetches one web page from a website the user has allowed, and logs it. Sends the
    /// address and nothing else: no cookies, no sign-in.
    pub async fn page(&self, store: &Store, url: &Url, purpose: &str) -> Result<Fetched, String> {
        let site = policy::site_of(url);
        if !store.get().sites.contains(&site) {
            return Err(format!("{site} is not a website you have allowed."));
        }
        let logged = store.begin("page", purpose, &site, url.as_str().len())?;
        let outcome = self.get_page(url).await;
        store.end(
            logged,
            match &outcome {
                Ok(Fetched::Page(_)) => "ok".into(),
                Ok(Fetched::Redirect(_)) => "redirected".into(),
                Err(reason) => reason.chars().take(200).collect(),
            },
        );
        outcome
    }

    async fn get_page(&self, url: &Url) -> Result<Fetched, String> {
        let unreachable = |e: reqwest::Error| {
            if e.is_timeout() {
                "The website took too long to answer.".to_string()
            } else {
                format!("The website could not be reached: {}", root_cause(&e))
            }
        };
        let mut response = self
            .pages
            .get(url.clone())
            .header("Accept", "text/html,application/xhtml+xml")
            .timeout(PAGE_TIMEOUT)
            .send()
            .await
            .map_err(unreachable)?;

        let status = response.status();
        let header = |name: &str| {
            response
                .headers()
                .get(name)
                .and_then(|value| value.to_str().ok())
                .unwrap_or_default()
                .to_string()
        };
        // Some websites answer a first visit with a test that only a browser run by a
        // person passes, and say so in a header. The app stops there: it does not try to
        // pass for one.
        if CHALLENGE_HEADERS
            .iter()
            .any(|name| !header(name).is_empty())
        {
            return Err(CHALLENGED.into());
        }
        if status.is_redirection() {
            return url
                .join(&header("location"))
                .map(|next| Fetched::Redirect(next.into()))
                .map_err(|_| "The website redirected to an address that makes no sense.".into());
        }
        if !status.is_success() {
            return Err(format!(
                "{} (The website answered {status}.)",
                explain_page(status)
            ));
        }
        let kind = header("content-type").to_lowercase();
        if !(kind.starts_with("text/html") || kind.starts_with("application/xhtml+xml")) {
            return Err("That address does not lead to a web page.".into());
        }

        let too_large = || "The page is too large to be a job posting.".to_string();
        if response
            .content_length()
            .is_some_and(|length| length > MAX_PAGE as u64)
        {
            return Err(too_large());
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(unreachable)? {
            if bytes.len() + chunk.len() > MAX_PAGE {
                return Err(too_large());
            }
            bytes.extend_from_slice(&chunk);
        }
        let encoding = kind
            .split(';')
            .find_map(|part| part.trim().strip_prefix("charset="))
            .and_then(|label| encoding_rs::Encoding::for_label(label.trim_matches('"').as_bytes()))
            .unwrap_or(encoding_rs::UTF_8);
        Ok(Fetched::Page(Page {
            url: url.to_string(),
            html: encoding.decode(&bytes).0.into_owned(),
        }))
    }

    /// Sends a chat request to the approved model and returns its JSON answer.
    /// The interface supplies the conversation and says which model the user was shown; the
    /// address, model and key come from here, and if they have changed since nothing is sent.
    pub async fn chat(
        &self,
        store: &Store,
        id: String,
        purpose: String,
        approved: Approved,
        conversation: Conversation,
    ) -> Result<Json, String> {
        let llm = store
            .get()
            .llm
            .ok_or("No language model is set up yet. Add one in Settings.")?;
        if (&approved.base_url, &approved.model) != (&llm.base_url, &llm.model) {
            return Err("The language model was changed in Settings in the meantime, so nothing more was sent. Start again.".into());
        }
        let url = policy::chat_endpoint(&llm.base_url)?;
        let local = policy::is_local(&url);
        let host = policy::host_of(&url);

        let payload = serde_json::to_vec(&Payload {
            model: &llm.model,
            conversation: &conversation,
        })
        .map_err(|e| e.to_string())?;
        let mut request = self
            .client
            .post(url)
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .timeout(if local { LOCAL_TIMEOUT } else { HOSTED_TIMEOUT });
        if llm.key_saved {
            let key = self
                .keys
                .read(&llm.key_account)?
                .ok_or("The saved API key is missing. Enter it again in Settings.")?;
            request = request.bearer_auth(key);
        } else if !local {
            return Err("No API key is saved. Add it in Settings.".into());
        }
        let logged = store.begin("llm", &purpose, &host, payload.len())?;

        let (stop, stopped) = oneshot::channel();
        self.running.lock().unwrap().insert(id.clone(), stop);
        // Cancelling holds until the last byte of the answer is in, not just its headers.
        let outcome = tokio::select! {
            outcome = answer(request.body(payload)) => outcome,
            _ = stopped => Err("Cancelled.".into()),
        };
        self.running.lock().unwrap().remove(&id);

        store.end(
            logged,
            match &outcome {
                Ok(_) => "ok".into(),
                Err(failure) => failure.logged.clone(),
            },
        );
        outcome.map_err(|failure| failure.told)
    }
}

/// Sends a request to a model service and reads the whole answer.
async fn answer(request: reqwest::RequestBuilder) -> Result<Json, Failure> {
    let mut response = request.send().await?;
    let status = response.status();
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        if bytes.len() + chunk.len() > MAX_ANSWER {
            return Err("The model service sent an answer that is far too large.".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    if status.is_success() {
        return serde_json::from_slice(&bytes)
            .map_err(|_| "The model service sent an answer that is not JSON.".into());
    }
    let detail: String = String::from_utf8_lossy(&bytes).chars().take(300).collect();
    Err(Failure {
        told: format!(
            "{} (The service answered {status}. {detail})",
            explain(status)
        ),
        logged: format!("{} ({status})", explain(status)),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    /// A stand-in model server on this computer: answers one request and hands back what it
    /// was sent. `delay` makes it slow, to give a cancellation something to interrupt.
    async fn server(
        status: &str,
        reply: &str,
        delay: Duration,
    ) -> (String, tokio::task::JoinHandle<String>) {
        let head = format!("{status}\r\nContent-Type: application/json");
        let (address, received) = serving(&head, reply.as_bytes(), delay).await;
        (format!("{address}/v1"), received)
    }

    /// A stand-in server for any kind of answer: `head` is the status and the headers that
    /// matter to the test.
    async fn serving(
        head: &str,
        reply: &[u8],
        delay: Duration,
    ) -> (String, tokio::task::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let mut response = format!(
            "HTTP/1.1 {head}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            reply.len()
        )
        .into_bytes();
        response.extend_from_slice(reply);
        let received = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut request = Vec::new();
            let mut buffer = [0u8; 4096];
            loop {
                let read = socket.read(&mut buffer).await.unwrap();
                request.extend_from_slice(&buffer[..read]);
                let text = String::from_utf8_lossy(&request);
                let Some(head_end) = text.find("\r\n\r\n") else {
                    continue;
                };
                let length: usize = text
                    .lines()
                    .find_map(|line| {
                        line.to_lowercase()
                            .strip_prefix("content-length:")
                            .map(|v| v.trim().parse().unwrap())
                    })
                    .unwrap_or(0);
                if request.len() >= head_end + 4 + length || read == 0 {
                    break;
                }
            }
            tokio::time::sleep(delay).await;
            let _ = socket.write_all(&response).await;
            String::from_utf8_lossy(&request).into_owned()
        });
        (address, received)
    }

    fn approved(dir: &std::path::Path, base_url: &str) -> Store {
        let store = Store::open(dir, false);
        store
            .update(|policy| {
                policy.llm = Some(Llm {
                    base_url: base_url.into(),
                    model: "approved-model".into(),
                    key_saved: false,
                    key_account: String::new(),
                })
            })
            .unwrap();
        store
    }

    fn question() -> Conversation {
        serde_json::from_value(serde_json::json!({
            "model": "whatever-the-interface-asked-for",
            "tools": ["anything"],
            "messages": [{ "role": "user", "content": "hi" }]
        }))
        .unwrap()
    }

    /// The model the user was shown: the one that is approved, unless a test says otherwise.
    fn shown(base_url: &str) -> Approved {
        Approved {
            base_url: base_url.into(),
            model: "approved-model".into(),
        }
    }

    /// A credential store in memory that any number of `Egress` can share with a test.
    #[derive(Clone, Default)]
    struct Fake(std::sync::Arc<Mutex<HashMap<String, String>>>);

    impl Keys for Fake {
        fn save(&self, account: &str, key: &str) -> Result<(), String> {
            self.0.lock().unwrap().insert(account.into(), key.into());
            Ok(())
        }
        fn read(&self, account: &str) -> Result<Option<String>, String> {
            Ok(self.0.lock().unwrap().get(account).cloned())
        }
        fn forget(&self, account: &str) -> Result<(), String> {
            self.0.lock().unwrap().remove(account);
            Ok(())
        }
    }

    fn with_fake_keys() -> (Egress, Fake) {
        let keys = Fake::default();
        let mut egress = Egress::new(false).unwrap();
        egress.keys = Box::new(keys.clone());
        (egress, keys)
    }

    #[tokio::test]
    async fn a_request_goes_to_the_approved_model_and_is_logged() {
        let dir = tempfile::tempdir().unwrap();
        let (address, received) = server(
            "200 OK",
            r#"{"choices":[{"message":{"content":"{}"}}]}"#,
            Duration::ZERO,
        )
        .await;
        let store = approved(dir.path(), &address);

        let answer = Egress::new(false)
            .unwrap()
            .chat(
                &store,
                "1".into(),
                "fit".into(),
                shown(&address),
                question(),
            )
            .await
            .unwrap();
        assert_eq!(answer["choices"][0]["message"]["content"], "{}");

        let request = received.await.unwrap();
        assert!(request.starts_with("POST /v1/chat/completions "));
        // The model is the one the user approved, whatever the interface put in the request.
        assert!(request.contains(r#""model":"approved-model""#));
        assert!(!request.contains("whatever-the-interface-asked-for"));
        // Nor can the interface add to a request anything the app does not use.
        assert!(!request.contains("tools"));
        // No key was saved, so none is sent.
        assert!(!request.to_lowercase().contains("authorization:"));

        let log = store.recent(10);
        assert_eq!(log.len(), 1);
        assert_eq!(
            (
                log[0].service.as_str(),
                log[0].purpose.as_str(),
                log[0].outcome.as_str()
            ),
            ("llm", "fit", "ok")
        );
        assert!(log[0].host.starts_with("127.0.0.1:"));
        assert!(log[0].bytes_sent > 0);
    }

    #[tokio::test]
    async fn an_error_from_the_service_is_reported_and_logged() {
        let dir = tempfile::tempdir().unwrap();
        let (address, _received) = server(
            "401 Unauthorized",
            r#"{"message":"bad key"}"#,
            Duration::ZERO,
        )
        .await;
        let store = approved(dir.path(), &address);

        let error = Egress::new(false)
            .unwrap()
            .chat(
                &store,
                "1".into(),
                "fit".into(),
                shown(&address),
                question(),
            )
            .await
            .unwrap_err();
        assert!(
            error.starts_with("The service did not accept the API key.")
                && error.contains("401")
                && error.contains("bad key"),
            "{error}"
        );
        // The log keeps what happened, not the service's words, which may repeat a document.
        let logged = &store.recent(1)[0].outcome;
        assert!(
            logged.contains("401") && !logged.contains("bad key"),
            "{logged}"
        );
    }

    #[tokio::test]
    async fn nothing_is_sent_to_another_model_than_the_one_shown() {
        let dir = tempfile::tempdir().unwrap();
        let store = approved(dir.path(), "http://127.0.0.1:9/v1");
        let egress = Egress::new(false).unwrap();
        let mut other_model = shown("http://127.0.0.1:9/v1");
        other_model.model = "another-model".into();
        for stale in [shown("http://localhost:11434/v1"), other_model] {
            let error = egress
                .chat(&store, "1".into(), "fit".into(), stale, question())
                .await
                .unwrap_err();
            assert!(error.contains("nothing more was sent"), "{error}");
        }
        assert!(store.recent(10).is_empty());
    }

    #[tokio::test]
    async fn nothing_is_sent_that_cannot_be_logged() {
        let dir = tempfile::tempdir().unwrap();
        // A folder where the log should be: it cannot be opened for writing.
        std::fs::create_dir(dir.path().join("outbound.log")).unwrap();
        let store = approved(dir.path(), "http://127.0.0.1:9/v1");
        let error = Egress::new(false)
            .unwrap()
            .chat(
                &store,
                "1".into(),
                "fit".into(),
                shown("http://127.0.0.1:9/v1"),
                question(),
            )
            .await
            .unwrap_err();
        assert!(error.contains("nothing was sent"), "{error}");
    }

    #[tokio::test]
    async fn nothing_is_sent_when_the_log_opens_but_cannot_be_written() {
        let dir = tempfile::tempdir().unwrap();
        let (address, received) = server("200 OK", "{}", Duration::ZERO).await;
        let mut store = approved(dir.path(), &address);
        store.fill_log();
        let error = Egress::new(false)
            .unwrap()
            .chat(
                &store,
                "1".into(),
                "fit".into(),
                shown(&address),
                question(),
            )
            .await
            .unwrap_err();
        assert!(error.contains("nothing was sent"), "{error}");
        // The server is still waiting for its first request.
        let wait = tokio::time::timeout(Duration::from_millis(200), received);
        assert!(wait.await.is_err());
    }

    #[tokio::test]
    async fn a_request_can_be_cancelled_while_the_answer_is_arriving() {
        let dir = tempfile::tempdir().unwrap();
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}/v1", listener.local_addr().unwrap());
        let store = approved(dir.path(), &address);
        let egress = Egress::new(false).unwrap();

        let waiting = egress.chat(
            &store,
            "half".into(),
            "fit".into(),
            shown(&address),
            question(),
        );
        let cancel = async {
            let (mut socket, _) = listener.accept().await.unwrap();
            let _ = socket.read(&mut [0u8; 4096]).await.unwrap();
            let half = "HTTP/1.1 200 OK\r\nContent-Length: 11\r\n\r\n{\"ok\"";
            socket.write_all(half.as_bytes()).await.unwrap();
            tokio::time::sleep(Duration::from_millis(200)).await;
            egress.cancel("half");
            tokio::time::sleep(Duration::from_millis(100)).await;
            let _ = socket.write_all(b":true}").await;
        };
        let (outcome, ()) = tokio::join!(waiting, cancel);
        assert_eq!(outcome.unwrap_err(), "Cancelled.");
        assert_eq!(store.recent(1)[0].outcome, "Cancelled.");
    }

    const FIRST: &str = "https://one.example.com/v1";
    const SECOND: &str = "https://two.example.com/v1";

    #[test]
    fn a_key_stays_with_the_host_it_was_entered_for() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path(), false);
        let (egress, keys) = with_fake_keys();
        let current = || {
            let llm = store.get().llm.unwrap();
            (
                llm.key_saved,
                keys.read(&llm.key_account).unwrap().unwrap_or_default(),
            )
        };

        egress.adopt(&store, FIRST, "m", Some("first-key")).unwrap();
        assert_eq!(current(), (true, "first-key".into()));
        // Another model at the same host: the key still applies.
        egress.adopt(&store, FIRST, "larger", None).unwrap();
        assert_eq!(current(), (true, "first-key".into()));
        // Another host without a key: the old one is not carried over, and is removed.
        egress.adopt(&store, SECOND, "m", None).unwrap();
        assert_eq!(current(), (false, String::new()));
        assert!(keys.0.lock().unwrap().is_empty());

        egress
            .adopt(&store, SECOND, "m", Some("second-key"))
            .unwrap();
        egress.abandon(&store).unwrap();
        assert!(store.get().llm.is_none());
        assert!(keys.0.lock().unwrap().is_empty());
    }

    #[test]
    fn a_change_of_model_that_fails_leaves_the_old_model_with_its_own_key() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path(), false);
        let (egress, keys) = with_fake_keys();
        egress.adopt(&store, FIRST, "m", Some("first-key")).unwrap();

        // A folder where the new policy would be written: the update cannot succeed.
        let blocked = dir.path().join("policy.json.new");
        std::fs::create_dir(&blocked).unwrap();
        // Another host, and the same one with a new key.
        for host in [SECOND, FIRST] {
            assert!(egress.adopt(&store, host, "n", Some("second-key")).is_err());
            let llm = store.get().llm.unwrap();
            assert_eq!((llm.base_url.as_str(), llm.model.as_str()), (FIRST, "m"));
            assert_eq!(keys.read(&llm.key_account).unwrap().unwrap(), "first-key");
            assert_eq!(keys.0.lock().unwrap().len(), 1);
        }

        // Once it can be written, each new key takes the place of the one before.
        std::fs::remove_dir(&blocked).unwrap();
        for key in ["second-key", "third-key", "fourth-key"] {
            egress.adopt(&store, FIRST, "m", Some(key)).unwrap();
            let llm = store.get().llm.unwrap();
            assert_eq!(keys.read(&llm.key_account).unwrap().unwrap(), key);
            assert_eq!(keys.0.lock().unwrap().len(), 1);
        }
    }

    #[test]
    fn a_key_from_before_they_were_kept_by_host_is_used_and_then_retired() {
        let dir = tempfile::tempdir().unwrap();
        let policy = format!(r#"{{"llm":{{"base_url":"{FIRST}","model":"m","key_saved":true}}}}"#);
        std::fs::write(dir.path().join("policy.json"), policy).unwrap();
        let store = Store::open(dir.path(), false);
        let (egress, keys) = with_fake_keys();
        keys.save("language-model-api-key", "old-key").unwrap();

        egress.adopt(&store, FIRST, "larger", None).unwrap();
        let kept = store.get().llm.unwrap().key_account;
        assert_eq!(keys.read(&kept).unwrap().unwrap(), "old-key");
        egress.adopt(&store, FIRST, "m", Some("new-key")).unwrap();
        assert_eq!(keys.0.lock().unwrap().len(), 1);
        let kept = store.get().llm.unwrap().key_account;
        assert_eq!(keys.read(&kept).unwrap().unwrap(), "new-key");
    }

    #[tokio::test]
    async fn a_request_can_be_cancelled_while_waiting() {
        let dir = tempfile::tempdir().unwrap();
        let (address, _received) = server("200 OK", "{}", Duration::from_secs(30)).await;
        let store = approved(dir.path(), &address);
        let egress = Egress::new(false).unwrap();

        let waiting = egress.chat(
            &store,
            "slow".into(),
            "fit".into(),
            shown(&address),
            question(),
        );
        let cancel = async {
            tokio::time::sleep(Duration::from_millis(200)).await;
            egress.cancel("slow");
        };
        let (outcome, ()) = tokio::join!(waiting, cancel);
        assert_eq!(outcome.unwrap_err(), "Cancelled.");
        assert_eq!(store.recent(1)[0].outcome, "Cancelled.");
    }

    #[tokio::test]
    async fn nothing_is_sent_until_a_model_is_approved() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path(), false);
        let error = Egress::new(false)
            .unwrap()
            .chat(
                &store,
                "1".into(),
                "fit".into(),
                shown("https://api.example.com/v1"),
                question(),
            )
            .await
            .unwrap_err();
        assert!(error.contains("No language model"));
        assert!(store.recent(10).is_empty());
    }

    #[tokio::test]
    async fn a_hosted_model_without_a_key_is_refused_before_anything_is_sent() {
        let dir = tempfile::tempdir().unwrap();
        let store = approved(dir.path(), "https://api.example.com/v1");
        let error = Egress::new(false)
            .unwrap()
            .chat(
                &store,
                "1".into(),
                "fit".into(),
                shown("https://api.example.com/v1"),
                question(),
            )
            .await
            .unwrap_err();
        assert!(error.contains("No API key"));
        assert!(store.recent(10).is_empty());
    }

    /// An `Egress` whose page fetches can reach the stand-in server on this computer,
    /// which the real one refuses to do, and a policy that allows that server.
    fn fetching(dir: &std::path::Path, address: &str) -> (Egress, Store, Url) {
        let mut egress = Egress::new(false).unwrap();
        egress.pages = egress.client.clone();
        let url = Url::parse(&format!("{address}/jobs/123")).unwrap();
        let store = Store::open(dir, false);
        store
            .update(|policy| policy.sites.push(policy::site_of(&url)))
            .unwrap();
        (egress, store, url)
    }

    #[tokio::test]
    async fn a_page_from_an_allowed_website_is_fetched_and_logged() {
        let dir = tempfile::tempdir().unwrap();
        let (address, received) = serving(
            "200 OK\r\nContent-Type: text/html; charset=utf-8",
            "<h1>Analyst</h1>".as_bytes(),
            Duration::ZERO,
        )
        .await;
        let (egress, store, url) = fetching(dir.path(), &address);

        let Fetched::Page(page) = egress.page(&store, &url, "posting").await.unwrap() else {
            panic!("expected a page");
        };
        assert_eq!(page.html, "<h1>Analyst</h1>");
        assert_eq!(page.url, url.as_str());

        // The website learns the address asked for and which app asks, and nothing else.
        let request = received.await.unwrap().to_lowercase();
        assert!(request.starts_with("get /jobs/123 "));
        assert!(request.contains("user-agent: monkiness/"));
        assert!(!request.contains("cookie:") && !request.contains("authorization:"));

        let log = store.recent(10);
        assert_eq!(log.len(), 1);
        assert_eq!(
            (
                log[0].service.as_str(),
                log[0].purpose.as_str(),
                log[0].outcome.as_str()
            ),
            ("page", "posting", "ok")
        );
        assert!(log[0].host.starts_with("127.0.0.1:"));
    }

    #[tokio::test]
    async fn a_website_that_was_not_allowed_is_not_contacted() {
        let dir = tempfile::tempdir().unwrap();
        let (egress, _, url) = fetching(dir.path(), "http://127.0.0.1:9");
        let nothing_allowed = Store::open(&dir.path().join("elsewhere"), false);
        let error = egress
            .page(&nothing_allowed, &url, "posting")
            .await
            .unwrap_err();
        assert!(error.contains("not a website you have allowed"), "{error}");
        assert!(nothing_allowed.recent(10).is_empty());
    }

    #[tokio::test]
    async fn a_redirect_is_handed_back_and_not_followed() {
        let dir = tempfile::tempdir().unwrap();
        let (address, _received) = serving(
            "302 Found\r\nLocation: /sign-in?next=1",
            b"",
            Duration::ZERO,
        )
        .await;
        let (egress, store, url) = fetching(dir.path(), &address);

        let Fetched::Redirect(next) = egress.page(&store, &url, "posting").await.unwrap() else {
            panic!("expected a redirect");
        };
        assert_eq!(next, format!("{address}/sign-in?next=1"));
        assert_eq!(store.recent(1)[0].outcome, "redirected");
    }

    #[tokio::test]
    async fn only_a_web_page_of_reasonable_size_is_accepted() {
        let dir = tempfile::tempdir().unwrap();
        let (address, _received) = serving(
            "200 OK\r\nContent-Type: application/pdf",
            b"%PDF",
            Duration::ZERO,
        )
        .await;
        let (egress, store, url) = fetching(dir.path(), &address);
        let error = egress.page(&store, &url, "posting").await.unwrap_err();
        assert!(error.contains("does not lead to a web page"), "{error}");

        let large = vec![b'a'; MAX_PAGE + 1];
        let (address, _received) =
            serving("200 OK\r\nContent-Type: text/html", &large, Duration::ZERO).await;
        let (egress, store, url) = fetching(dir.path(), &address);
        let error = egress.page(&store, &url, "posting").await.unwrap_err();
        assert!(error.contains("too large"), "{error}");
    }

    #[tokio::test]
    async fn a_refusal_and_an_older_encoding_are_both_read_correctly() {
        let dir = tempfile::tempdir().unwrap();
        let (address, _received) = serving(
            "403 Forbidden\r\nContent-Type: text/html",
            b"",
            Duration::ZERO,
        )
        .await;
        let (egress, store, url) = fetching(dir.path(), &address);
        let error = egress.page(&store, &url, "posting").await.unwrap_err();
        assert!(
            error.contains("not signed in") && error.contains("403"),
            "{error}"
        );

        // "Zürich" as a page in Latin-1 sends it.
        let (address, _received) = serving(
            "200 OK\r\nContent-Type: text/html; charset=ISO-8859-1",
            b"Z\xfcrich",
            Duration::ZERO,
        )
        .await;
        let (egress, store, url) = fetching(dir.path(), &address);
        let Fetched::Page(page) = egress.page(&store, &url, "posting").await.unwrap() else {
            panic!("expected a page");
        };
        assert_eq!(page.html, "Zürich");
    }

    #[tokio::test]
    async fn a_test_for_browsers_is_reported_and_not_attempted() {
        let dir = tempfile::tempdir().unwrap();
        let (address, _received) = serving(
            "202 Accepted\r\nContent-Type: text/html\r\nx-amzn-waf-action: challenge",
            b"<script src=\"/challenge.js\"></script>",
            Duration::ZERO,
        )
        .await;
        let (egress, store, url) = fetching(dir.path(), &address);
        let error = egress.page(&store, &url, "posting").await.unwrap_err();
        assert_eq!(error, CHALLENGED);
        assert!(
            store.recent(1)[0]
                .outcome
                .starts_with("This website checks")
        );
    }

    #[tokio::test]
    async fn a_name_that_leads_to_this_computer_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let url = Url::parse("https://localhost:9/jobs").unwrap();
        let store = Store::open(dir.path(), false);
        store
            .update(|policy| policy.sites.push(policy::site_of(&url)))
            .unwrap();
        // The real client this time: the name is looked up, found to be local, and dropped.
        let error = Egress::new(false)
            .unwrap()
            .page(&store, &url, "posting")
            .await
            .unwrap_err();
        assert!(error.contains("local network"), "{error}");
    }

    #[test]
    fn page_fetches_are_spaced_out() {
        let egress = Egress::new(false).unwrap();
        assert!(egress.pace().is_ok());
        assert!(egress.pace().is_err());
    }
}
