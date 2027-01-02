//! Process configuration, read once at startup and rejected whole when wrong.
//!
//! Failing here is the point: a service that started with no credential would either
//! serve its operations to anyone or refuse every caller while reporting healthy. Both
//! are worse than a deploy that does not come up.

use std::fmt;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};

use axum::http::Uri;
use axum::http::uri::Scheme;
use jsonwebtoken::Algorithm;

/// Shortest bearer credential accepted. Matches v10r's own floor for bearer tokens
/// (`mcp/auth.ts` warns below 32) — long enough that guessing is not a strategy.
pub const MIN_TOKEN_LEN: usize = 32;
/// Default port when `PORT` is unset. Hosts that assign a port (Render) set `PORT`.
pub const DEFAULT_PORT: u16 = 8080;

/// A credential whose `Debug` output is redacted, so a stray `{:?}` cannot log it.
pub struct Secret(String);

impl Secret {
    pub fn expose(&self) -> &[u8] {
        self.0.as_bytes()
    }
}

impl fmt::Debug for Secret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Secret(<redacted>)")
    }
}

#[derive(Debug)]
pub struct Config {
    pub addr: SocketAddr,
    pub token: Option<Secret>,
    /// The credential being rotated out (`SERVICE_TOKEN_PREVIOUS`), still accepted so the
    /// caller can switch after the service — the `_PREVIOUS` convention of v10r's key ring.
    pub previous_token: Option<Secret>,
    pub trusted_caller: Option<TrustedCaller>,
}

/// The one Vercel project and environment whose identity tokens are accepted.
#[derive(Clone, Debug)]
pub struct TrustedCaller {
    pub issuer: String,
    pub audience: String,
    pub project_id: String,
    pub environment: String,
    pub algorithms: Vec<Algorithm>,
}

const DEFAULT_CALLER_ALGORITHM: &str = "RS256";

fn supported_algorithm(name: &str) -> Option<Algorithm> {
    match name {
        "RS256" => Some(Algorithm::RS256),
        "ES384" => Some(Algorithm::ES384),
        _ => None,
    }
}

/// Why startup was refused. The messages name the variable, never its value.
#[derive(Debug, PartialEq, Eq)]
pub enum ConfigError {
    MissingToken,
    ShortToken,
    MalformedToken,
    ShortPreviousToken,
    MalformedPreviousToken,
    RepeatedPreviousToken,
    InvalidHost,
    InvalidPort,
    IncompleteCaller(&'static str),
    MalformedCaller(&'static str),
    InvalidCallerIssuer,
    UnsupportedCallerAlgorithm,
}

impl fmt::Display for ConfigError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            ConfigError::MissingToken => "SERVICE_TOKEN is not set",
            ConfigError::ShortToken => "SERVICE_TOKEN is shorter than 32 characters",
            ConfigError::MalformedToken => {
                "SERVICE_TOKEN must be printable ASCII without spaces (check for a trailing newline)"
            }
            ConfigError::ShortPreviousToken => {
                "SERVICE_TOKEN_PREVIOUS is shorter than 32 characters"
            }
            ConfigError::MalformedPreviousToken => {
                "SERVICE_TOKEN_PREVIOUS must be printable ASCII without spaces (check for a trailing newline)"
            }
            ConfigError::RepeatedPreviousToken => {
                "SERVICE_TOKEN_PREVIOUS equals SERVICE_TOKEN — a rotation needs a new credential"
            }
            ConfigError::InvalidHost => "HOST is not an IP address",
            ConfigError::InvalidPort => "PORT is not a port number",
            ConfigError::IncompleteCaller(name) => {
                return write!(f, "{name} is not set, but another CALLER_ setting is");
            }
            ConfigError::MalformedCaller(name) => {
                return write!(f, "{name} must be printable ASCII without spaces");
            }
            ConfigError::InvalidCallerIssuer => {
                "CALLER_ISSUER must be an https URL without a trailing slash, query or credentials"
            }
            ConfigError::UnsupportedCallerAlgorithm => {
                "CALLER_ALGORITHMS may name only RS256 and ES384, separated by commas"
            }
        })
    }
}

impl Config {
    /// Build from an environment lookup. Taking a function instead of reading
    /// `std::env` directly keeps this testable without mutating process state.
    pub fn from_lookup(lookup: impl Fn(&str) -> Option<String>) -> Result<Config, ConfigError> {
        let host = match lookup("HOST") {
            None => IpAddr::V4(Ipv4Addr::UNSPECIFIED),
            Some(raw) => raw.parse().map_err(|_| ConfigError::InvalidHost)?,
        };
        let port = match lookup("PORT") {
            None => DEFAULT_PORT,
            Some(raw) => raw.parse().map_err(|_| ConfigError::InvalidPort)?,
        };
        let trusted_caller = read_trusted_caller(&lookup)?;
        let token = match lookup("SERVICE_TOKEN").filter(|t| !t.is_empty()) {
            Some(token) => {
                check_token(&token).map_err(|problem| match problem {
                    TokenProblem::Malformed => ConfigError::MalformedToken,
                    TokenProblem::Short => ConfigError::ShortToken,
                })?;
                Some(token)
            }
            None => None,
        };
        // Optional, and held to the same rules: a rotation must not quietly weaken the
        // credential the service accepts.
        let previous_token = match lookup("SERVICE_TOKEN_PREVIOUS").filter(|t| !t.is_empty()) {
            None => None,
            Some(previous) => {
                check_token(&previous).map_err(|problem| match problem {
                    TokenProblem::Malformed => ConfigError::MalformedPreviousToken,
                    TokenProblem::Short => ConfigError::ShortPreviousToken,
                })?;
                match &token {
                    None => return Err(ConfigError::MissingToken),
                    Some(current) if *current == previous => {
                        return Err(ConfigError::RepeatedPreviousToken);
                    }
                    Some(_) => {}
                }
                Some(Secret(previous))
            }
        };
        if token.is_none() && trusted_caller.is_none() {
            return Err(ConfigError::MissingToken);
        }
        Ok(Config {
            addr: SocketAddr::new(host, port),
            token: token.map(Secret),
            previous_token,
            trusted_caller,
        })
    }
}

fn read_trusted_caller(
    lookup: &impl Fn(&str) -> Option<String>,
) -> Result<Option<TrustedCaller>, ConfigError> {
    const ALGORITHMS: &str = "CALLER_ALGORITHMS";
    const REQUIRED: [&str; 4] = [
        "CALLER_ISSUER",
        "CALLER_AUDIENCE",
        "CALLER_PROJECT_ID",
        "CALLER_ENVIRONMENT",
    ];
    let setting = |name: &str| lookup(name).filter(|value| !value.is_empty());
    let required = REQUIRED.map(setting);
    let algorithms = setting(ALGORITHMS);
    if required.iter().all(Option::is_none) && algorithms.is_none() {
        return Ok(None);
    }
    for (name, value) in REQUIRED.iter().zip(&required) {
        match value {
            None => return Err(ConfigError::IncompleteCaller(name)),
            Some(value) if !value.bytes().all(|b| b.is_ascii_graphic()) => {
                return Err(ConfigError::MalformedCaller(name));
            }
            Some(_) => {}
        }
    }
    let [issuer, audience, project_id, environment] = required.map(Option::unwrap_or_default);
    if !is_trustworthy_issuer(&issuer) {
        return Err(ConfigError::InvalidCallerIssuer);
    }
    let algorithms = algorithms
        .as_deref()
        .unwrap_or(DEFAULT_CALLER_ALGORITHM)
        .split(',')
        .map(|name| supported_algorithm(name.trim()))
        .collect::<Option<Vec<_>>>()
        .ok_or(ConfigError::UnsupportedCallerAlgorithm)?;
    Ok(Some(TrustedCaller {
        issuer,
        audience,
        project_id,
        environment,
        algorithms,
    }))
}

fn is_trustworthy_issuer(issuer: &str) -> bool {
    if issuer.ends_with('/') || issuer.contains(['?', '#', '@']) {
        return false;
    }
    let Ok(uri) = issuer.parse::<Uri>() else {
        return false;
    };
    let on_this_machine = uri
        .host()
        .is_some_and(|host| host == "127.0.0.1" || host == "localhost");
    uri.host().is_some()
        && (uri.scheme() == Some(&Scheme::HTTPS)
            || (uri.scheme() == Some(&Scheme::HTTP) && on_this_machine))
}

enum TokenProblem {
    Malformed,
    Short,
}

fn check_token(token: &str) -> Result<(), TokenProblem> {
    // Printable ASCII, no whitespace: exactly what travels unchanged in an `Authorization`
    // header. A stray newline from `echo` would otherwise make every caller's (trimmed)
    // credential mismatch — a service that reports live and refuses everyone.
    if !token.bytes().all(|b| b.is_ascii_graphic()) {
        return Err(TokenProblem::Malformed);
    }
    if token.len() < MIN_TOKEN_LEN {
        return Err(TokenProblem::Short);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const TOKEN: &str = "0123456789abcdef0123456789abcdef";

    fn config(vars: &[(&str, &str)]) -> Result<Config, ConfigError> {
        let vars: Vec<(String, String)> = vars
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect();
        Config::from_lookup(move |key| vars.iter().find(|(k, _)| k == key).map(|(_, v)| v.clone()))
    }

    #[test]
    fn defaults_bind_every_interface_on_8080() {
        let config = config(&[("SERVICE_TOKEN", TOKEN)]).unwrap();
        assert_eq!(config.addr, "0.0.0.0:8080".parse().unwrap());
    }

    #[test]
    fn port_and_host_are_honoured() {
        let config = config(&[
            ("SERVICE_TOKEN", TOKEN),
            ("PORT", "10000"),
            ("HOST", "127.0.0.1"),
        ])
        .unwrap();
        assert_eq!(config.addr, "127.0.0.1:10000".parse().unwrap());
    }

    #[test]
    fn missing_or_short_credential_fails_closed() {
        assert_eq!(config(&[]).unwrap_err(), ConfigError::MissingToken);
        assert_eq!(
            config(&[("SERVICE_TOKEN", "")]).unwrap_err(),
            ConfigError::MissingToken
        );
        assert_eq!(
            config(&[("SERVICE_TOKEN", "short")]).unwrap_err(),
            ConfigError::ShortToken
        );
        for malformed in [
            format!("{TOKEN}\n"),
            format!(" {TOKEN}"),
            format!("{TOKEN}é"),
            "0123456789 abcdef0123456789abcdef0".to_owned(),
        ] {
            assert_eq!(
                config(&[("SERVICE_TOKEN", malformed.as_str())]).unwrap_err(),
                ConfigError::MalformedToken,
                "{malformed:?}"
            );
        }
    }

    #[test]
    fn malformed_bind_settings_are_refused() {
        assert_eq!(
            config(&[("SERVICE_TOKEN", TOKEN), ("PORT", "eighty")]).unwrap_err(),
            ConfigError::InvalidPort
        );
        assert_eq!(
            config(&[("SERVICE_TOKEN", TOKEN), ("HOST", "localhost")]).unwrap_err(),
            ConfigError::InvalidHost
        );
    }

    #[test]
    fn a_previous_credential_is_optional_and_held_to_the_same_rules() {
        const PREVIOUS: &str = "fedcba9876543210fedcba9876543210";
        assert!(
            config(&[("SERVICE_TOKEN", TOKEN)])
                .unwrap()
                .previous_token
                .is_none()
        );
        assert!(
            config(&[("SERVICE_TOKEN", TOKEN), ("SERVICE_TOKEN_PREVIOUS", "")])
                .unwrap()
                .previous_token
                .is_none()
        );
        let rotating = config(&[
            ("SERVICE_TOKEN", TOKEN),
            ("SERVICE_TOKEN_PREVIOUS", PREVIOUS),
        ]);
        assert_eq!(
            rotating.unwrap().previous_token.unwrap().expose(),
            PREVIOUS.as_bytes()
        );
        for (previous, refused) in [
            ("short", ConfigError::ShortPreviousToken),
            (
                "fedcba9876543210fedcba987654321\n",
                ConfigError::MalformedPreviousToken,
            ),
            (TOKEN, ConfigError::RepeatedPreviousToken),
        ] {
            assert_eq!(
                config(&[
                    ("SERVICE_TOKEN", TOKEN),
                    ("SERVICE_TOKEN_PREVIOUS", previous)
                ])
                .unwrap_err(),
                refused,
                "{previous:?}"
            );
        }
    }

    #[test]
    fn the_credential_never_reaches_debug_output() {
        const PREVIOUS: &str = "fedcba9876543210fedcba9876543210";
        let config = config(&[
            ("SERVICE_TOKEN", TOKEN),
            ("SERVICE_TOKEN_PREVIOUS", PREVIOUS),
        ])
        .unwrap();
        let printed = format!("{config:?}");
        assert!(!printed.contains(TOKEN) && !printed.contains(PREVIOUS));
    }

    const CALLER: [(&str, &str); 4] = [
        ("CALLER_ISSUER", "https://oidc.vercel.com/acme"),
        ("CALLER_AUDIENCE", "https://runtime-lab.example"),
        ("CALLER_PROJECT_ID", "prj_123"),
        ("CALLER_ENVIRONMENT", "production"),
    ];

    fn caller_with(name: &str, value: &str) -> Result<Config, ConfigError> {
        let mut vars: Vec<_> = CALLER.into_iter().filter(|(key, _)| *key != name).collect();
        vars.push((name, value));
        config(&vars)
    }

    #[test]
    fn no_caller_is_trusted_by_default() {
        let config = config(&[("SERVICE_TOKEN", TOKEN), ("CALLER_ISSUER", "")]).unwrap();
        assert!(config.trusted_caller.is_none());
    }

    #[test]
    fn a_trusted_caller_makes_the_static_credential_optional() {
        let config = config(&CALLER).unwrap();
        assert!(config.token.is_none());
        let caller = config.trusted_caller.unwrap();
        assert_eq!(caller.algorithms, [Algorithm::RS256]);
        assert_eq!(caller.project_id, "prj_123");
    }

    #[test]
    fn a_previous_credential_without_a_current_one_is_refused() {
        assert_eq!(
            caller_with("SERVICE_TOKEN_PREVIOUS", TOKEN).unwrap_err(),
            ConfigError::MissingToken
        );
    }

    #[test]
    fn a_half_configured_caller_is_refused() {
        for (missing, _) in CALLER {
            assert_eq!(
                caller_with(missing, "").unwrap_err(),
                ConfigError::IncompleteCaller(missing)
            );
        }
        assert_eq!(
            config(&[("SERVICE_TOKEN", TOKEN), ("CALLER_ALGORITHMS", "RS256")]).unwrap_err(),
            ConfigError::IncompleteCaller("CALLER_ISSUER")
        );
        assert_eq!(
            caller_with("CALLER_AUDIENCE", "https://a b").unwrap_err(),
            ConfigError::MalformedCaller("CALLER_AUDIENCE")
        );
    }

    #[test]
    fn the_issuer_must_be_reached_over_tls() {
        for refused in [
            "http://oidc.vercel.com/acme",
            "http://127.0.0.1.example.com",
            "https://oidc.vercel.com/acme/",
            "https://user@oidc.vercel.com",
            "https://oidc.vercel.com/acme?x=1",
            "oidc.vercel.com",
        ] {
            assert_eq!(
                caller_with("CALLER_ISSUER", refused).unwrap_err(),
                ConfigError::InvalidCallerIssuer,
                "{refused}"
            );
        }
        assert!(caller_with("CALLER_ISSUER", "http://127.0.0.1:9000").is_ok());
    }

    #[test]
    fn only_supported_algorithms_can_be_declared() {
        let declared = caller_with("CALLER_ALGORITHMS", "RS256, ES384").unwrap();
        assert_eq!(
            declared.trusted_caller.unwrap().algorithms,
            [Algorithm::RS256, Algorithm::ES384]
        );
        for refused in ["none", "HS256", "ML-DSA-65", "RS256,", "RS256,HS256"] {
            assert_eq!(
                caller_with("CALLER_ALGORITHMS", refused).unwrap_err(),
                ConfigError::UnsupportedCallerAlgorithm,
                "{refused}"
            );
        }
    }
}
