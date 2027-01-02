use alloc::string::String;
use core::fmt;

use crate::key::KeyId;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SignatureAlgorithm {
    MlDsa65,
    EcdsaP384,
}

impl fmt::Display for SignatureAlgorithm {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::MlDsa65 => "ML-DSA-65",
            Self::EcdsaP384 => "ECDSA P-384",
        })
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Refusal {
    Unreadable(&'static str),
    MissingSignature(SignatureAlgorithm),
    WrongSignature(SignatureAlgorithm),
    UnknownKey(KeyId),
    TestKey(KeyId),
    OtherProduct { expected: String, found: String },
    OlderVersion { installed: u64, offered: u64 },
    KeyChangeOutOfOrder { expected: u64, found: u64 },
    UnusableKeyList(&'static str),
    UnsafePath(String),
    ListedTwice(String),
    MissingFile(String),
    ChangedFile(String),
    UnlistedFile(String),
}

impl fmt::Display for Refusal {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unreadable(what) => write!(f, "the {what} cannot be read"),
            Self::MissingSignature(algorithm) => write!(f, "the {algorithm} signature is missing"),
            Self::WrongSignature(algorithm) => {
                write!(f, "the {algorithm} signature does not fit the content")
            }
            Self::UnknownKey(id) => write!(f, "key {id} is not trusted for this"),
            Self::TestKey(id) => write!(f, "key {id} is a test key"),
            Self::OtherProduct { expected, found } => {
                write!(f, "made for product {found:?}, this is {expected:?}")
            }
            Self::OlderVersion { installed, offered } => {
                write!(f, "version {offered} is older than installed {installed}")
            }
            Self::KeyChangeOutOfOrder { expected, found } => {
                write!(
                    f,
                    "key change {found} does not follow, expected number {expected}"
                )
            }
            Self::UnusableKeyList(why) => write!(f, "the list of keys is unusable: {why}"),
            Self::UnsafePath(path) => write!(f, "unsafe file path {path:?}"),
            Self::ListedTwice(path) => write!(f, "file {path:?} is listed twice"),
            Self::MissingFile(path) => write!(f, "file {path:?} is missing"),
            Self::ChangedFile(path) => write!(f, "file {path:?} was changed"),
            Self::UnlistedFile(path) => write!(f, "file {path:?} is not in the manifest"),
        }
    }
}

impl core::error::Error for Refusal {}
