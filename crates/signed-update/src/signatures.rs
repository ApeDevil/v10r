use alloc::string::String;
use alloc::vec::Vec;

use base64ct::{Base64, Encoding};
use serde::{Deserialize, Serialize};

use crate::key::{KeyId, PublicKey, SigningKey};
use crate::refusal::{Refusal, SignatureAlgorithm};

const FORMAT: &str = "v10r.signed-update.signatures/1";
const MAX_SIGNATURES_BYTES: usize = 16 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Statement {
    Release,
    KeyChange,
}

impl Statement {
    fn signed_bytes(self, key: &KeyId, document: &[u8]) -> Vec<u8> {
        let label: &[u8] = match self {
            Self::Release => b"v10r.signed-update/1 release\0",
            Self::KeyChange => b"v10r.signed-update/1 key-change\0",
        };
        [label, key.as_str().as_bytes(), b"\0", document].concat()
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TwoSignatures {
    format: String,
    key_id: KeyId,
    #[serde(default)]
    ml_dsa_65: Option<String>,
    #[serde(default)]
    ecdsa_p384: Option<String>,
}

impl TwoSignatures {
    pub(crate) fn new(key_id: KeyId, ml_dsa_65: &[u8], ecdsa_p384: &[u8]) -> Self {
        Self {
            format: FORMAT.into(),
            key_id,
            ml_dsa_65: Some(Base64::encode_string(ml_dsa_65)),
            ecdsa_p384: Some(Base64::encode_string(ecdsa_p384)),
        }
    }

    pub fn from_json(json: &[u8]) -> Result<Self, Refusal> {
        const UNREADABLE: Refusal = Refusal::Unreadable("signatures");
        if json.len() > MAX_SIGNATURES_BYTES {
            return Err(UNREADABLE);
        }
        let signatures: Self = serde_json::from_slice(json).map_err(|_| UNREADABLE)?;
        if signatures.format != FORMAT {
            return Err(UNREADABLE);
        }
        Ok(signatures)
    }

    pub fn to_json(&self) -> Vec<u8> {
        serde_json::to_vec_pretty(self).expect("signatures are plain text")
    }

    pub(crate) fn both(&self) -> Result<(Vec<u8>, Vec<u8>), Refusal> {
        let decoded = |text: &Option<String>, algorithm| {
            let text = text
                .as_deref()
                .ok_or(Refusal::MissingSignature(algorithm))?;
            Base64::decode_vec(text).map_err(|_| Refusal::WrongSignature(algorithm))
        };
        Ok((
            decoded(&self.ml_dsa_65, SignatureAlgorithm::MlDsa65)?,
            decoded(&self.ecdsa_p384, SignatureAlgorithm::EcdsaP384)?,
        ))
    }
}

#[derive(Clone, Debug)]
pub struct SignedDocument {
    pub document: Vec<u8>,
    pub signatures: Vec<u8>,
}

impl SignedDocument {
    pub(crate) fn sign(statement: Statement, document: Vec<u8>, key: &SigningKey) -> Self {
        let message = statement.signed_bytes(key.public().id(), &document);
        Self {
            signatures: key.sign(&message).to_json(),
            document,
        }
    }

    pub(crate) fn check<'keys>(
        &self,
        statement: Statement,
        trusted: impl IntoIterator<Item = &'keys PublicKey>,
    ) -> Result<(), Refusal> {
        let signatures = TwoSignatures::from_json(&self.signatures)?;
        let key = trusted
            .into_iter()
            .find(|key| *key.id() == signatures.key_id)
            .ok_or_else(|| Refusal::UnknownKey(signatures.key_id.clone()))?;
        key.check(
            &statement.signed_bytes(key.id(), &self.document),
            &signatures,
        )
    }
}
