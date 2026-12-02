//! The only code in the app that talks to the network. The interface has no network access
//! of its own; every request it wants goes through here, where it is checked against the
//! policy the user approved, sent, and written to the log.

use crate::policy::{self, LogEntry, Store};
use serde_json::Value as Json;
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;
use tokio::sync::oneshot;

/// A hosted model answers within this, or the request is given up.
const HOSTED_TIMEOUT: Duration = Duration::from_secs(120);
/// A model running on a laptop can be slow.
const LOCAL_TIMEOUT: Duration = Duration::from_secs(600);

/// Where the API key is kept in the operating system's credential store.
const KEY_ACCOUNT: &str = "language-model-api-key";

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
    /// Requests in flight, by the id the interface gave them, so each can be cancelled.
    running: Mutex<HashMap<String, oneshot::Sender<()>>>,
    key_service: &'static str,
}

impl Egress {
    pub fn new(development: bool) -> Result<Self, String> {
        let client = reqwest::Client::builder()
            // A redirect could lead to a host the user never approved.
            .redirect(reqwest::redirect::Policy::none())
            .user_agent(concat!("Monkiness/", env!("CARGO_PKG_VERSION")))
            .build()
            .map_err(|e| e.to_string())?;
        Ok(Egress {
            client,
            running: Mutex::new(HashMap::new()),
            key_service: if development {
                "com.monkiness.desktop.dev"
            } else {
                "com.monkiness.desktop"
            },
        })
    }

    fn key_entry(&self) -> Result<keyring::Entry, String> {
        keyring::Entry::new(self.key_service, KEY_ACCOUNT).map_err(|e| e.to_string())
    }

    pub fn save_key(&self, key: &str) -> Result<(), String> {
        self.key_entry()?
            .set_password(key)
            .map_err(|e| e.to_string())
    }

    pub fn forget_key(&self) -> Result<(), String> {
        match self.key_entry()?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }

    pub fn key(&self) -> Result<Option<String>, String> {
        match self.key_entry()?.get_password() {
            Ok(key) => Ok(Some(key)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    pub fn cancel(&self, id: &str) {
        if let Some(stop) = self.running.lock().unwrap().remove(id) {
            let _ = stop.send(());
        }
    }

    /// Sends a chat request to the approved model and returns its JSON answer.
    /// The interface supplies the conversation; the address, model and key come from here.
    pub async fn chat(
        &self,
        store: &Store,
        id: String,
        purpose: String,
        mut body: Json,
    ) -> Result<Json, String> {
        let llm = store
            .get()
            .llm
            .ok_or("No language model is set up yet. Add one in Settings.")?;
        let url = policy::chat_endpoint(&llm.base_url)?;
        let local = policy::is_local(&url);
        let host = policy::host_of(&url);

        body["model"] = Json::String(llm.model.clone());
        let payload = serde_json::to_vec(&body).map_err(|e| e.to_string())?;
        let mut request = self
            .client
            .post(url)
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .timeout(if local { LOCAL_TIMEOUT } else { HOSTED_TIMEOUT });
        if llm.key_saved {
            let key = self
                .key()?
                .ok_or("The saved API key is missing. Enter it again in Settings.")?;
            request = request.bearer_auth(key);
        } else if !local {
            return Err("No API key is saved. Add it in Settings.".into());
        }

        let (stop, stopped) = oneshot::channel();
        self.running.lock().unwrap().insert(id.clone(), stop);
        let bytes_sent = payload.len();
        let outcome = tokio::select! {
            response = request.body(payload).send() => match response {
                Ok(response) => {
                    let status = response.status();
                    let text = response.text().await.unwrap_or_default();
                    if status.is_success() {
                        serde_json::from_str::<Json>(&text)
                            .map_err(|_| "The model service sent an answer that is not JSON.".to_string())
                    } else {
                        let detail: String = text.chars().take(300).collect();
                        Err(format!(
                            "{} (The service answered {status}. {detail})",
                            explain(status)
                        ))
                    }
                }
                Err(e) if e.is_timeout() => Err("The model took too long to answer.".to_string()),
                Err(e) => Err(format!("The model service could not be reached: {e}")),
            },
            _ = stopped => Err("Cancelled.".to_string()),
        };
        self.running.lock().unwrap().remove(&id);

        store.record(&LogEntry {
            at: policy::now(),
            service: "llm".into(),
            purpose,
            host,
            bytes_sent,
            outcome: match &outcome {
                Ok(_) => "ok".into(),
                Err(reason) => reason.chars().take(200).collect(),
            },
        });
        outcome
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::policy::Llm;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    /// A stand-in model server on this computer: answers one request and hands back what it
    /// was sent. `delay` makes it slow, to give a cancellation something to interrupt.
    async fn server(
        status: &str,
        reply: &str,
        delay: Duration,
    ) -> (String, tokio::task::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}/v1", listener.local_addr().unwrap());
        let response = format!(
            "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{reply}",
            reply.len()
        );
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
            let _ = socket.write_all(response.as_bytes()).await;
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
                })
            })
            .unwrap();
        store
    }

    fn question() -> Json {
        serde_json::json!({ "model": "whatever-the-interface-asked-for", "messages": [{ "role": "user", "content": "hi" }] })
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
            .chat(&store, "1".into(), "fit".into(), question())
            .await
            .unwrap();
        assert_eq!(answer["choices"][0]["message"]["content"], "{}");

        let request = received.await.unwrap();
        assert!(request.starts_with("POST /v1/chat/completions "));
        // The model is the one the user approved, whatever the interface put in the request.
        assert!(request.contains(r#""model":"approved-model""#));
        assert!(!request.contains("whatever-the-interface-asked-for"));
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
            .chat(&store, "1".into(), "fit".into(), question())
            .await
            .unwrap_err();
        assert!(
            error.starts_with("The service did not accept the API key.")
                && error.contains("401")
                && error.contains("bad key"),
            "{error}"
        );
        assert!(store.recent(1)[0].outcome.contains("401"));
    }

    #[tokio::test]
    async fn a_request_can_be_cancelled_while_waiting() {
        let dir = tempfile::tempdir().unwrap();
        let (address, _received) = server("200 OK", "{}", Duration::from_secs(30)).await;
        let store = approved(dir.path(), &address);
        let egress = Egress::new(false).unwrap();

        let waiting = egress.chat(&store, "slow".into(), "fit".into(), question());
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
            .chat(&store, "1".into(), "fit".into(), question())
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
            .chat(&store, "1".into(), "fit".into(), question())
            .await
            .unwrap_err();
        assert!(error.contains("No API key"));
        assert!(store.recent(10).is_empty());
    }
}
