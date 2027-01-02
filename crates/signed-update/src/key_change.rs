use alloc::string::String;

use serde::{Deserialize, Serialize};

use crate::key::SigningKey;
use crate::refusal::Refusal;
use crate::signatures::{SignedDocument, Statement};
use crate::trust::MakerKeys;

const FORMAT: &str = "v10r.signed-update.key-change/1";

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct KeyChange {
    format: String,
    product: String,
    number: u64,
    keys: MakerKeys,
}

impl KeyChange {
    pub fn new(product: &str, number: u64, keys: MakerKeys) -> Self {
        Self {
            format: FORMAT.into(),
            product: product.into(),
            number,
            keys,
        }
    }

    pub(crate) fn from_json(json: &[u8]) -> Result<Self, Refusal> {
        const UNREADABLE: Refusal = Refusal::Unreadable("key change");
        let change: Self = serde_json::from_slice(json).map_err(|_| UNREADABLE)?;
        if change.format != FORMAT {
            return Err(UNREADABLE);
        }
        Ok(change)
    }

    pub fn sign(&self, root: &SigningKey) -> SignedDocument {
        let document = serde_json::to_vec_pretty(self).expect("a key change is plain text");
        SignedDocument::sign(Statement::KeyChange, document, root)
    }

    pub fn product(&self) -> &str {
        &self.product
    }

    pub fn number(&self) -> u64 {
        self.number
    }

    pub(crate) fn into_keys(self) -> MakerKeys {
        self.keys
    }
}
