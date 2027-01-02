//! The issuer's published signing keys, fetched when needed and held for a bounded time.

use std::sync::{PoisonError, RwLock};
use std::time::{Duration, Instant};

use axum::body::Bytes;
use axum::http::uri::Scheme;
use axum::http::{StatusCode, Uri};
use http_body_util::{BodyExt, Empty, Limited};
use hyper_rustls::{HttpsConnector, HttpsConnectorBuilder};
use hyper_util::client::legacy::Client;
use hyper_util::client::legacy::connect::HttpConnector;
use hyper_util::rt::TokioExecutor;
use jsonwebtoken::jwk::{Jwk, JwkSet};
use tokio::sync::Mutex;

use crate::caller_identity::Refusal;

const MAX_KEY_SET_BYTES: usize = 64 * 1024;

#[derive(Clone, Copy)]
pub struct KeyBounds {
    /// A key the issuer withdrew is accepted for at most this long.
    pub held_for: Duration,
    /// Least time between two fetches, whatever callers send.
    pub between_fetches: Duration,
    pub fetch_within: Duration,
}

pub const KEY_BOUNDS: KeyBounds = KeyBounds {
    held_for: Duration::from_secs(600),
    between_fetches: Duration::from_secs(10),
    fetch_within: Duration::from_secs(3),
};

struct HeldKeys {
    keys: JwkSet,
    requested_at: Instant,
}

pub struct IssuerKeys {
    address: Uri,
    client: Client<HttpsConnector<HttpConnector>, Empty<Bytes>>,
    bounds: KeyBounds,
    held: RwLock<Option<HeldKeys>>,
    last_fetch: Mutex<Option<Instant>>,
}

impl IssuerKeys {
    pub fn new(issuer: &str, bounds: KeyBounds) -> std::io::Result<IssuerKeys> {
        let address: Uri = format!("{issuer}/.well-known/jwks")
            .parse()
            .map_err(std::io::Error::other)?;
        let schemes = HttpsConnectorBuilder::new()
            .with_provider_and_native_roots(rustls::crypto::aws_lc_rs::default_provider())?;
        let connector = if address.scheme() == Some(&Scheme::HTTP) {
            schemes.https_or_http()
        } else {
            schemes.https_only()
        };
        Ok(IssuerKeys {
            address,
            client: Client::builder(TokioExecutor::new())
                .pool_max_idle_per_host(0)
                .build(connector.enable_http1().build()),
            bounds,
            held: RwLock::new(None),
            last_fetch: Mutex::new(None),
        })
    }

    pub async fn find(&self, key_id: &str) -> Result<Jwk, Refusal> {
        if let Ok(key) = self.find_held(key_id) {
            return Ok(key);
        }
        let mut last_fetch = self.last_fetch.lock().await;
        let held = self.find_held(key_id);
        let fetched_recently =
            last_fetch.is_some_and(|at| at.elapsed() < self.bounds.between_fetches);
        if held.is_ok() || fetched_recently {
            return held;
        }
        let requested_at = Instant::now();
        *last_fetch = Some(requested_at);
        match self.fetch().await {
            Ok(keys) => {
                *self.held.write().unwrap_or_else(PoisonError::into_inner) =
                    Some(HeldKeys { keys, requested_at });
            }
            Err(reason) => crate::log::emit(
                serde_json::json!({ "event": "issuer_keys_unavailable", "reason": reason }),
            ),
        }
        self.find_held(key_id)
    }

    fn find_held(&self, key_id: &str) -> Result<Jwk, Refusal> {
        let held = self.held.read().unwrap_or_else(PoisonError::into_inner);
        let usable = held
            .as_ref()
            .filter(|held| held.requested_at.elapsed() < self.bounds.held_for)
            .ok_or(Refusal::KeysUnavailable)?;
        usable.keys.find(key_id).cloned().ok_or(Refusal::UnknownKey)
    }

    async fn fetch(&self) -> Result<JwkSet, &'static str> {
        tokio::time::timeout(self.bounds.fetch_within, async {
            let response = self
                .client
                .get(self.address.clone())
                .await
                .map_err(|_| "no_answer")?;
            if response.status() != StatusCode::OK {
                return Err("unexpected_status");
            }
            let body = Limited::new(response.into_body(), MAX_KEY_SET_BYTES)
                .collect()
                .await
                .map_err(|_| "unreadable_body")?;
            serde_json::from_slice(&body.to_bytes()).map_err(|_| "not_a_key_set")
        })
        .await
        .unwrap_or(Err("timed_out"))
    }
}
