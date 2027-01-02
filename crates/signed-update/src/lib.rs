#![no_std]

extern crate alloc;
#[cfg(feature = "command-line")]
extern crate std;

mod key;
mod key_change;
mod manifest;
mod refusal;
#[cfg(feature = "command-line")]
pub mod release_directory;
mod signatures;
mod trust;

pub use key::{KeyId, PublicKey, SigningKey};
pub use key_change::KeyChange;
pub use manifest::{FileCheck, ListedFile, ReleaseManifest};
pub use refusal::{Refusal, SignatureAlgorithm};
pub use signatures::{SignedDocument, Statement, TwoSignatures};
pub use trust::{CheckedRelease, MakerKeys, TrustStore};
