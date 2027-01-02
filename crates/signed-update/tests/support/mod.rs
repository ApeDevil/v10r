#![allow(dead_code)]

use getrandom::{rand_core::UnwrapErr, SysRng};
use serde_json::Value;
use v10r_signed_update::{
    KeyChange, ListedFile, MakerKeys, PublicKey, ReleaseManifest, SignedDocument, SigningKey,
    TrustStore,
};

pub const PRODUCT: &str = "garage-door";
pub const FIRMWARE: &[u8] = b"open and close, second edition";

pub fn test_only_key() -> SigningKey {
    SigningKey::generate_test_only(&mut UnwrapErr(SysRng))
}

pub struct Maker {
    pub release: SigningKey,
    pub root: SigningKey,
}

impl Maker {
    pub fn new() -> Self {
        Self {
            release: test_only_key(),
            root: test_only_key(),
        }
    }

    pub fn keys(&self) -> MakerKeys {
        maker_keys(&self.release, &self.root)
    }

    pub fn door(&self) -> TrustStore {
        TrustStore::new_for_tests(PRODUCT, self.keys()).unwrap()
    }
}

pub fn maker_keys(release: &SigningKey, root: &SigningKey) -> MakerKeys {
    MakerKeys::new(vec![public(release)], vec![public(root)]).unwrap()
}

pub fn public(key: &SigningKey) -> PublicKey {
    key.public().clone()
}

pub fn manifest(product: &str, version: u64) -> ReleaseManifest {
    let files = vec![ListedFile::from_content("firmware.bin", FIRMWARE)];
    ReleaseManifest::new(product, version, files).unwrap()
}

pub fn release(version: u64, key: &SigningKey) -> SignedDocument {
    manifest(PRODUCT, version).sign(key)
}

pub fn key_change(number: u64, keys: MakerKeys, root: &SigningKey) -> SignedDocument {
    KeyChange::new(PRODUCT, number, keys).sign(root)
}

pub fn edit_json(json: &mut Vec<u8>, edit: impl FnOnce(&mut Value)) {
    let mut value = serde_json::from_slice(json).unwrap();
    edit(&mut value);
    *json = serde_json::to_vec_pretty(&value).unwrap();
}
