use alloc::string::String;
use alloc::vec::Vec;

use serde::{Deserialize, Serialize};

use crate::key::{KeyId, PublicKey};
use crate::key_change::KeyChange;
use crate::manifest::ReleaseManifest;
use crate::refusal::Refusal;
use crate::signatures::{SignedDocument, Statement};

const FORMAT: &str = "v10r.signed-update.trust/1";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MakerKeys {
    release: Vec<PublicKey>,
    root: Vec<PublicKey>,
}

impl MakerKeys {
    pub fn new(release: Vec<PublicKey>, root: Vec<PublicKey>) -> Result<Self, Refusal> {
        let keys = Self { release, root };
        keys.check()?;
        Ok(keys)
    }

    fn check(&self) -> Result<(), Refusal> {
        if self.release.is_empty() {
            return Err(Refusal::UnusableKeyList("it has no release key"));
        }
        if self.root.is_empty() {
            return Err(Refusal::UnusableKeyList("it has no root key"));
        }
        if self.release.iter().any(|key| self.root.contains(key)) {
            return Err(Refusal::UnusableKeyList(
                "one key is both release key and root key",
            ));
        }
        Ok(())
    }

    fn all(&self) -> impl Iterator<Item = &PublicKey> {
        self.release.iter().chain(&self.root)
    }
}

#[derive(Clone, Debug)]
pub struct CheckedRelease {
    manifest: ReleaseManifest,
}

impl CheckedRelease {
    pub fn manifest(&self) -> &ReleaseManifest {
        &self.manifest
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrustStore {
    format: String,
    product: String,
    installed_version: u64,
    key_change_number: u64,
    accepts_test_keys: bool,
    maker_keys: MakerKeys,
    owner_keys: Vec<PublicKey>,
}

impl TrustStore {
    pub fn new(product: &str, maker_keys: MakerKeys) -> Result<Self, Refusal> {
        Self::start(product, maker_keys, false)
    }

    pub fn new_for_tests(product: &str, maker_keys: MakerKeys) -> Result<Self, Refusal> {
        Self::start(product, maker_keys, true)
    }

    fn start(
        product: &str,
        maker_keys: MakerKeys,
        accepts_test_keys: bool,
    ) -> Result<Self, Refusal> {
        let store = Self {
            format: FORMAT.into(),
            product: product.into(),
            installed_version: 0,
            key_change_number: 0,
            accepts_test_keys,
            maker_keys,
            owner_keys: Vec::new(),
        };
        store.check_consistency()?;
        Ok(store)
    }

    pub fn from_json(json: &[u8]) -> Result<Self, Refusal> {
        const UNREADABLE: Refusal = Refusal::Unreadable("trust store");
        let store: Self = serde_json::from_slice(json).map_err(|_| UNREADABLE)?;
        if store.format != FORMAT {
            return Err(UNREADABLE);
        }
        store.check_consistency()?;
        Ok(store)
    }

    pub fn to_json(&self) -> Vec<u8> {
        serde_json::to_vec_pretty(self).expect("a trust store is plain text")
    }

    pub fn product(&self) -> &str {
        &self.product
    }

    pub fn installed_version(&self) -> u64 {
        self.installed_version
    }

    pub fn key_change_number(&self) -> u64 {
        self.key_change_number
    }

    pub fn check_release(&self, release: &SignedDocument) -> Result<CheckedRelease, Refusal> {
        let trusted = self.maker_keys.release.iter().chain(&self.owner_keys);
        release.check(Statement::Release, trusted)?;
        let manifest = ReleaseManifest::from_json(&release.document)?;
        self.check_product(manifest.product())?;
        if manifest.version() < self.installed_version {
            return Err(Refusal::OlderVersion {
                installed: self.installed_version,
                offered: manifest.version(),
            });
        }
        Ok(CheckedRelease { manifest })
    }

    pub fn record_installed(&mut self, release: &CheckedRelease) -> Result<(), Refusal> {
        self.check_product(release.manifest.product())?;
        self.installed_version = self.installed_version.max(release.manifest.version());
        Ok(())
    }

    pub fn accept_key_change(&mut self, signed: &SignedDocument) -> Result<(), Refusal> {
        signed.check(Statement::KeyChange, &self.maker_keys.root)?;
        let change = KeyChange::from_json(&signed.document)?;
        self.check_product(change.product())?;
        let expected = self.key_change_number.saturating_add(1);
        if change.number() != expected {
            return Err(Refusal::KeyChangeOutOfOrder {
                expected,
                found: change.number(),
            });
        }
        let mut next = self.clone();
        next.key_change_number = expected;
        next.maker_keys = change.into_keys();
        next.check_consistency()?;
        *self = next;
        Ok(())
    }

    pub fn trust_owner_key(&mut self, key: PublicKey) -> Result<(), Refusal> {
        self.check_key_marking(&key)?;
        if !self.owner_keys.contains(&key) {
            self.owner_keys.push(key);
        }
        Ok(())
    }

    pub fn forget_owner_key(&mut self, id: &KeyId) {
        self.owner_keys.retain(|key| key.id() != id);
    }

    fn check_product(&self, found: &str) -> Result<(), Refusal> {
        if found == self.product {
            return Ok(());
        }
        Err(Refusal::OtherProduct {
            expected: self.product.clone(),
            found: found.into(),
        })
    }

    fn check_consistency(&self) -> Result<(), Refusal> {
        self.maker_keys.check()?;
        self.maker_keys
            .all()
            .chain(&self.owner_keys)
            .try_for_each(|key| self.check_key_marking(key))
    }

    fn check_key_marking(&self, key: &PublicKey) -> Result<(), Refusal> {
        if key.is_test_only() && !self.accepts_test_keys {
            return Err(Refusal::TestKey(key.id().clone()));
        }
        Ok(())
    }
}
