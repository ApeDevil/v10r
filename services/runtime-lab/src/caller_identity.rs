//! Who is calling, established by a short-lived Vercel identity token instead of a shared secret.
//! Design, bounds and switch-over: `docs/blueprint/architecture/external-service.md`, section
//! "Caller identity".

use jsonwebtoken::errors::{Error, ErrorKind};
use jsonwebtoken::jwk::{Jwk, KeyAlgorithm, PublicKeyUse};
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header};
use serde::Deserialize;

use crate::config::TrustedCaller;
use crate::issuer_keys::{IssuerKeys, KEY_BOUNDS, KeyBounds};

const CLOCK_SKEW_SECONDS: u64 = 60;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refusal {
    Unreadable,
    UndeclaredAlgorithm,
    UnknownKey,
    KeysUnavailable,
    WrongSignature,
    Expired,
    NotYetValid,
    WrongIssuer,
    WrongAudience,
    WrongProject,
    WrongEnvironment,
}

impl Refusal {
    pub fn label(self) -> &'static str {
        match self {
            Refusal::Unreadable => "unreadable",
            Refusal::UndeclaredAlgorithm => "undeclared_algorithm",
            Refusal::UnknownKey => "unknown_key",
            Refusal::KeysUnavailable => "keys_unavailable",
            Refusal::WrongSignature => "wrong_signature",
            Refusal::Expired => "expired",
            Refusal::NotYetValid => "not_yet_valid",
            Refusal::WrongIssuer => "wrong_issuer",
            Refusal::WrongAudience => "wrong_audience",
            Refusal::WrongProject => "wrong_project",
            Refusal::WrongEnvironment => "wrong_environment",
        }
    }
}

impl From<Error> for Refusal {
    fn from(error: Error) -> Refusal {
        match error.kind() {
            ErrorKind::InvalidSignature => Refusal::WrongSignature,
            ErrorKind::ExpiredSignature => Refusal::Expired,
            ErrorKind::ImmatureSignature => Refusal::NotYetValid,
            ErrorKind::InvalidIssuer => Refusal::WrongIssuer,
            ErrorKind::InvalidAudience => Refusal::WrongAudience,
            ErrorKind::InvalidAlgorithm => Refusal::UndeclaredAlgorithm,
            _ => Refusal::Unreadable,
        }
    }
}

#[derive(Deserialize)]
struct CallerClaims {
    project_id: String,
    environment: String,
}

pub struct CallerIdentity {
    trusted: TrustedCaller,
    keys: IssuerKeys,
}

impl CallerIdentity {
    pub fn new(trusted: TrustedCaller) -> std::io::Result<CallerIdentity> {
        CallerIdentity::bounded(trusted, KEY_BOUNDS)
    }

    fn bounded(trusted: TrustedCaller, bounds: KeyBounds) -> std::io::Result<CallerIdentity> {
        let keys = IssuerKeys::new(&trusted.issuer, bounds)?;
        Ok(CallerIdentity { trusted, keys })
    }

    pub async fn verify(&self, token: &str) -> Result<(), Refusal> {
        let header = decode_header(token)?;
        if !self.trusted.algorithms.contains(&header.alg) {
            return Err(Refusal::UndeclaredAlgorithm);
        }
        let key_id = header.kid.ok_or(Refusal::UnknownKey)?;
        let key = self.keys.find(&key_id).await?;
        if !is_meant_for(&key, header.alg) {
            return Err(Refusal::UnknownKey);
        }
        let claims = decode::<CallerClaims>(
            token,
            &DecodingKey::from_jwk(&key)?,
            &self.expectations(header.alg),
        )?
        .claims;
        if claims.project_id != self.trusted.project_id {
            return Err(Refusal::WrongProject);
        }
        if claims.environment != self.trusted.environment {
            return Err(Refusal::WrongEnvironment);
        }
        Ok(())
    }

    fn expectations(&self, algorithm: Algorithm) -> Validation {
        let mut validation = Validation::new(algorithm);
        validation.set_required_spec_claims(&["exp", "iss", "aud"]);
        validation.set_issuer(&[&self.trusted.issuer]);
        validation.set_audience(&[&self.trusted.audience]);
        validation.validate_nbf = true;
        validation.leeway = CLOCK_SKEW_SECONDS;
        validation
    }
}

fn is_meant_for(key: &Jwk, algorithm: Algorithm) -> bool {
    let signs = matches!(
        key.common.public_key_use,
        None | Some(PublicKeyUse::Signature)
    );
    signs
        && key
            .common
            .key_algorithm
            .is_none_or(|declared| declared == KeyAlgorithm::from(algorithm))
}

#[cfg(test)]
pub(crate) mod tests {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::{Arc, LazyLock, Mutex};
    use std::time::Duration;

    use aws_lc_rs::encoding::{AsDer, Pkcs8V1Der};
    use aws_lc_rs::rsa::{KeyPair, KeySize};
    use aws_lc_rs::signature::{ECDSA_P384_SHA384_FIXED_SIGNING, EcdsaKeyPair};
    use axum::Json;
    use axum::http::StatusCode;
    use axum::response::IntoResponse;
    use axum::routing::get;
    use jsonwebtoken::{EncodingKey, Header, encode, get_current_timestamp};
    use serde_json::{Value, json};

    use super::*;

    const AUDIENCE: &str = "https://runtime-lab.example";
    const PROJECT: &str = "prj_v10r";
    const ENVIRONMENT: &str = "production";

    const PKCS8_HEADER_OF_RSA_2048: usize = 26;

    fn rsa_key() -> EncodingKey {
        let pair = KeyPair::generate(KeySize::Rsa2048).unwrap();
        let pkcs8 = AsDer::<Pkcs8V1Der>::as_der(&pair).unwrap();
        EncodingKey::from_rsa_der(&pkcs8.as_ref()[PKCS8_HEADER_OF_RSA_2048..])
    }

    static ISSUER_KEY: LazyLock<EncodingKey> = LazyLock::new(rsa_key);
    static OTHER_KEY: LazyLock<EncodingKey> = LazyLock::new(rsa_key);
    static P384_KEY: LazyLock<EncodingKey> = LazyLock::new(|| {
        let pair = EcdsaKeyPair::generate(&ECDSA_P384_SHA384_FIXED_SIGNING).unwrap();
        EncodingKey::from_ec_der(pair.to_pkcs8v1().unwrap().as_ref())
    });

    fn published(key: &EncodingKey, algorithm: Algorithm, key_id: &str) -> Value {
        let mut jwk = Jwk::from_encoding_key(key, algorithm).unwrap();
        jwk.common.key_id = Some(key_id.to_owned());
        jwk.common.public_key_use = Some(PublicKeyUse::Signature);
        serde_json::to_value(jwk).unwrap()
    }

    type Answer = Arc<Mutex<(StatusCode, Value)>>;

    pub(crate) struct LocalIssuer {
        pub(crate) address: String,
        answer: Answer,
        fetches: Arc<AtomicUsize>,
    }

    impl LocalIssuer {
        pub(crate) async fn start() -> LocalIssuer {
            let keys = json!({ "keys": [published(&ISSUER_KEY, Algorithm::RS256, "key-1")] });
            let answer: Answer = Arc::new(Mutex::new((StatusCode::OK, keys)));
            let fetches = Arc::new(AtomicUsize::new(0));
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let address = format!("http://{}/acme", listener.local_addr().unwrap());
            let (serving, counting) = (answer.clone(), fetches.clone());
            let app = axum::Router::new().route(
                "/acme/.well-known/jwks",
                get(move || {
                    counting.fetch_add(1, Ordering::SeqCst);
                    let (status, body) = serving.lock().unwrap().clone();
                    async move { (status, Json(body)).into_response() }
                }),
            );
            tokio::spawn(async move { axum_serve(listener, app).await });
            LocalIssuer {
                address,
                answer,
                fetches,
            }
        }

        fn publish(&self, keys: Value) {
            *self.answer.lock().unwrap() = (StatusCode::OK, json!({ "keys": keys }));
        }

        fn fail(&self) {
            self.answer.lock().unwrap().0 = StatusCode::SERVICE_UNAVAILABLE;
        }

        fn fetches(&self) -> usize {
            self.fetches.load(Ordering::SeqCst)
        }

        pub(crate) fn trusted(&self) -> TrustedCaller {
            TrustedCaller {
                issuer: self.address.clone(),
                audience: AUDIENCE.to_owned(),
                project_id: PROJECT.to_owned(),
                environment: ENVIRONMENT.to_owned(),
                algorithms: vec![Algorithm::RS256],
            }
        }

        fn verifier(&self) -> CallerIdentity {
            CallerIdentity::new(self.trusted()).unwrap()
        }

        fn claims(&self) -> Value {
            let now = get_current_timestamp();
            json!({
                "iss": self.address,
                "aud": AUDIENCE,
                "sub": "owner:acme:project:v10r:environment:production",
                "project_id": PROJECT,
                "environment": ENVIRONMENT,
                "iat": now,
                "nbf": now,
                "exp": now + 7200,
            })
        }

        fn claims_with(&self, name: &str, value: impl Into<Value>) -> Value {
            let mut claims = self.claims();
            claims[name] = value.into();
            claims
        }

        pub(crate) fn token(&self) -> String {
            sign(&self.claims())
        }
    }

    async fn axum_serve(listener: tokio::net::TcpListener, app: axum::Router) {
        loop {
            let Ok((stream, _)) = listener.accept().await else {
                return;
            };
            let service = hyper_util::service::TowerToHyperService::new(app.clone());
            tokio::spawn(
                hyper::server::conn::http1::Builder::new()
                    .serve_connection(hyper_util::rt::TokioIo::new(stream), service),
            );
        }
    }

    fn sign_as(claims: &Value, algorithm: Algorithm, key_id: &str, key: &EncodingKey) -> String {
        let mut header = Header::new(algorithm);
        header.kid = Some(key_id.to_owned());
        encode(&header, claims, key).unwrap()
    }

    fn sign(claims: &Value) -> String {
        sign_as(claims, Algorithm::RS256, "key-1", &ISSUER_KEY)
    }

    #[tokio::test]
    async fn the_trusted_project_and_environment_are_accepted() {
        let issuer = LocalIssuer::start().await;
        assert_eq!(issuer.verifier().verify(&issuer.token()).await, Ok(()));
    }

    #[tokio::test]
    async fn an_expired_token_is_refused() {
        let issuer = LocalIssuer::start().await;
        let now = get_current_timestamp();
        let verifier = issuer.verifier();
        let expired = sign(&issuer.claims_with("exp", now - CLOCK_SKEW_SECONDS - 5));
        assert_eq!(verifier.verify(&expired).await, Err(Refusal::Expired));
        let early = sign(&issuer.claims_with("nbf", now + CLOCK_SKEW_SECONDS + 30));
        assert_eq!(verifier.verify(&early).await, Err(Refusal::NotYetValid));
    }

    #[tokio::test]
    async fn a_token_signed_by_another_key_is_refused() {
        let issuer = LocalIssuer::start().await;
        let verifier = issuer.verifier();
        let forged = sign_as(&issuer.claims(), Algorithm::RS256, "key-1", &OTHER_KEY);
        assert_eq!(verifier.verify(&forged).await, Err(Refusal::WrongSignature));
        let unpublished = sign_as(&issuer.claims(), Algorithm::RS256, "key-9", &OTHER_KEY);
        assert_eq!(
            verifier.verify(&unpublished).await,
            Err(Refusal::UnknownKey)
        );
    }

    #[tokio::test]
    async fn a_token_for_another_audience_or_from_another_issuer_is_refused() {
        let issuer = LocalIssuer::start().await;
        let verifier = issuer.verifier();
        for (claim, value, refusal) in [
            ("aud", "https://vercel.com/acme", Refusal::WrongAudience),
            ("iss", "https://oidc.vercel.com/other", Refusal::WrongIssuer),
        ] {
            let token = sign(&issuer.claims_with(claim, value));
            assert_eq!(verifier.verify(&token).await, Err(refusal), "{claim}");
        }
    }

    #[tokio::test]
    async fn a_token_of_another_project_or_environment_is_refused() {
        let issuer = LocalIssuer::start().await;
        let verifier = issuer.verifier();
        for (claim, value, refusal) in [
            ("project_id", "prj_other", Refusal::WrongProject),
            ("environment", "preview", Refusal::WrongEnvironment),
        ] {
            let token = sign(&issuer.claims_with(claim, value));
            assert_eq!(verifier.verify(&token).await, Err(refusal), "{claim}");
        }
    }

    #[tokio::test]
    async fn a_token_missing_a_checked_claim_is_refused() {
        let issuer = LocalIssuer::start().await;
        let verifier = issuer.verifier();
        for claim in ["iss", "aud", "exp", "project_id", "environment"] {
            let mut claims = issuer.claims();
            claims.as_object_mut().unwrap().remove(claim);
            assert_eq!(
                verifier.verify(&sign(&claims)).await,
                Err(Refusal::Unreadable),
                "{claim}"
            );
        }
        for garbage in ["", "a.b.c", "not a token"] {
            assert_eq!(verifier.verify(garbage).await, Err(Refusal::Unreadable));
        }
    }

    #[tokio::test]
    async fn only_declared_algorithms_are_accepted() {
        let issuer = LocalIssuer::start().await;
        issuer.publish(json!([
            published(&ISSUER_KEY, Algorithm::RS256, "key-1"),
            published(&P384_KEY, Algorithm::ES384, "key-2"),
        ]));
        let elliptic = sign_as(&issuer.claims(), Algorithm::ES384, "key-2", &P384_KEY);
        assert_eq!(
            issuer.verifier().verify(&elliptic).await,
            Err(Refusal::UndeclaredAlgorithm)
        );
        let secret = EncodingKey::from_secret(b"a secret the attacker chose").unwrap();
        let symmetric = sign_as(&issuer.claims(), Algorithm::HS256, "key-1", &secret);
        assert_eq!(
            issuer.verifier().verify(&symmetric).await,
            Err(Refusal::UndeclaredAlgorithm)
        );

        let mut both = issuer.trusted();
        both.algorithms = vec![Algorithm::RS256, Algorithm::ES384];
        let both = CallerIdentity::new(both).unwrap();
        assert_eq!(both.verify(&elliptic).await, Ok(()));
        assert_eq!(both.verify(&issuer.token()).await, Ok(()));
        let mismatched = sign_as(&issuer.claims(), Algorithm::RS256, "key-2", &ISSUER_KEY);
        assert_eq!(both.verify(&mismatched).await, Err(Refusal::UnknownKey));
    }

    #[tokio::test]
    async fn a_post_quantum_key_beside_the_declared_one_changes_nothing() {
        let issuer = LocalIssuer::start().await;
        issuer.publish(json!([
            { "kty": "AKP", "alg": "ML-DSA-65", "use": "sig", "kid": "key-pq", "pub": "AAAA" },
            published(&ISSUER_KEY, Algorithm::RS256, "key-1"),
        ]));
        assert_eq!(issuer.verifier().verify(&issuer.token()).await, Ok(()));
    }

    #[tokio::test]
    async fn the_keys_are_fetched_once_and_then_held() {
        let issuer = LocalIssuer::start().await;
        let verifier = Arc::new(issuer.verifier());
        let calls = (0..8).map(|_| {
            let (verifier, token) = (verifier.clone(), issuer.token());
            tokio::spawn(async move { verifier.verify(&token).await })
        });
        for call in calls.collect::<Vec<_>>() {
            assert_eq!(call.await.unwrap(), Ok(()));
        }
        assert_eq!(issuer.fetches(), 1);
        for attempt in 0..8 {
            let unknown = format!("made-up-{attempt}");
            let token = sign_as(&issuer.claims(), Algorithm::RS256, &unknown, &OTHER_KEY);
            assert_eq!(verifier.verify(&token).await, Err(Refusal::UnknownKey));
        }
        assert_eq!(issuer.fetches(), 1);
    }

    const SHORT: KeyBounds = KeyBounds {
        held_for: Duration::from_millis(300),
        between_fetches: Duration::from_millis(50),
        fetch_within: Duration::from_millis(200),
    };

    #[tokio::test]
    async fn a_rotated_key_is_picked_up_while_the_old_set_is_held() {
        let issuer = LocalIssuer::start().await;
        let bounds = KeyBounds {
            held_for: Duration::from_secs(600),
            ..SHORT
        };
        let verifier = CallerIdentity::bounded(issuer.trusted(), bounds).unwrap();
        assert_eq!(verifier.verify(&issuer.token()).await, Ok(()));
        issuer.publish(json!([published(&OTHER_KEY, Algorithm::RS256, "key-2")]));
        tokio::time::sleep(SHORT.between_fetches * 2).await;
        let rotated = sign_as(&issuer.claims(), Algorithm::RS256, "key-2", &OTHER_KEY);
        assert_eq!(verifier.verify(&rotated).await, Ok(()));
        assert_eq!(
            verifier.verify(&issuer.token()).await,
            Err(Refusal::UnknownKey)
        );
    }

    #[tokio::test]
    async fn an_unreachable_issuer_leads_to_a_refusal() {
        let issuer = LocalIssuer::start().await;
        let mut elsewhere = issuer.trusted();
        elsewhere.issuer = "http://127.0.0.1:1".to_owned();
        let verifier = CallerIdentity::new(elsewhere).unwrap();
        assert_eq!(
            verifier.verify(&issuer.token()).await,
            Err(Refusal::KeysUnavailable)
        );
    }

    #[tokio::test]
    async fn held_keys_are_not_used_past_their_bound() {
        let issuer = LocalIssuer::start().await;
        let verifier = CallerIdentity::bounded(issuer.trusted(), SHORT).unwrap();
        assert_eq!(verifier.verify(&issuer.token()).await, Ok(()));
        issuer.fail();
        tokio::time::sleep(SHORT.held_for + Duration::from_millis(50)).await;
        assert_eq!(
            verifier.verify(&issuer.token()).await,
            Err(Refusal::KeysUnavailable)
        );
    }

    #[tokio::test]
    async fn a_silent_or_oversized_issuer_leads_to_a_refusal() {
        let silent = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let issuer = LocalIssuer::start().await;
        let mut trusted = issuer.trusted();
        trusted.issuer = format!("http://{}", silent.local_addr().unwrap());
        let verifier = CallerIdentity::bounded(trusted, SHORT).unwrap();
        assert_eq!(
            verifier.verify(&issuer.token()).await,
            Err(Refusal::KeysUnavailable)
        );

        let mut padded = published(&ISSUER_KEY, Algorithm::RS256, "key-1");
        padded["padding"] = "x".repeat(64 * 1024).into();
        issuer.publish(json!([padded]));
        assert_eq!(
            issuer.verifier().verify(&issuer.token()).await,
            Err(Refusal::KeysUnavailable)
        );
    }
}
