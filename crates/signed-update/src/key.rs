use alloc::string::String;
use alloc::vec::Vec;
use core::fmt;

use base64ct::{Base64, Encoding};
use ml_dsa::signature::{Keypair, Signer, Verifier};
use ml_dsa::{EncodedVerifyingKey, Generate, MlDsa65};
use p384::ecdsa;
use rand_core::CryptoRng;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

use crate::refusal::{Refusal, SignatureAlgorithm};
use crate::signatures::TwoSignatures;

const PUBLIC_KEY_FORMAT: &str = "v10r.signed-update.public-key/1";
const SIGNING_KEY_FORMAT: &str = "v10r.signed-update.signing-key/1";

#[derive(Clone, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(transparent)]
pub struct KeyId(String);

impl KeyId {
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl fmt::Display for KeyId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl fmt::Debug for KeyId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "KeyId({})", self.0)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(try_from = "PublicKeyRecord", into = "PublicKeyRecord")]
pub struct PublicKey {
    id: KeyId,
    test_only: bool,
    ml_dsa_65: ml_dsa::VerifyingKey<MlDsa65>,
    ecdsa_p384: ecdsa::VerifyingKey,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct PublicKeyRecord {
    format: String,
    id: KeyId,
    test_only: bool,
    ml_dsa_65: String,
    ecdsa_p384: String,
}

impl PublicKey {
    fn new(
        test_only: bool,
        ml_dsa_65: ml_dsa::VerifyingKey<MlDsa65>,
        ecdsa_p384: ecdsa::VerifyingKey,
    ) -> Self {
        let mut hash = Sha256::new();
        hash.update(PUBLIC_KEY_FORMAT.as_bytes());
        hash.update([0, u8::from(test_only)]);
        hash.update(ml_dsa_65.encode());
        hash.update(ecdsa_p384.to_sec1_point(true).as_bytes());
        Self {
            id: KeyId(base16ct::lower::encode_string(&hash.finalize())),
            test_only,
            ml_dsa_65,
            ecdsa_p384,
        }
    }

    pub fn id(&self) -> &KeyId {
        &self.id
    }

    pub fn is_test_only(&self) -> bool {
        self.test_only
    }

    pub fn from_json(json: &[u8]) -> Result<Self, Refusal> {
        serde_json::from_slice(json).map_err(|_| Refusal::Unreadable("public key"))
    }

    pub fn to_json(&self) -> Vec<u8> {
        serde_json::to_vec_pretty(self).expect("a public key is plain text")
    }

    pub(crate) fn check(&self, message: &[u8], signatures: &TwoSignatures) -> Result<(), Refusal> {
        let (first, second) = signatures.both()?;
        let first = ml_dsa::Signature::<MlDsa65>::try_from(first.as_slice())
            .map_err(|_| Refusal::WrongSignature(SignatureAlgorithm::MlDsa65))?;
        let second = ecdsa::Signature::from_slice(&second)
            .map_err(|_| Refusal::WrongSignature(SignatureAlgorithm::EcdsaP384))?;
        self.ml_dsa_65
            .verify(message, &first)
            .map_err(|_| Refusal::WrongSignature(SignatureAlgorithm::MlDsa65))?;
        self.ecdsa_p384
            .verify(message, &second)
            .map_err(|_| Refusal::WrongSignature(SignatureAlgorithm::EcdsaP384))
    }
}

impl PartialEq for PublicKey {
    fn eq(&self, other: &Self) -> bool {
        self.id == other.id
    }
}

impl Eq for PublicKey {}

impl From<PublicKey> for PublicKeyRecord {
    fn from(key: PublicKey) -> Self {
        Self {
            format: PUBLIC_KEY_FORMAT.into(),
            ml_dsa_65: Base64::encode_string(&key.ml_dsa_65.encode()),
            ecdsa_p384: Base64::encode_string(key.ecdsa_p384.to_sec1_point(true).as_bytes()),
            test_only: key.test_only,
            id: key.id,
        }
    }
}

impl TryFrom<PublicKeyRecord> for PublicKey {
    type Error = &'static str;

    fn try_from(record: PublicKeyRecord) -> Result<Self, Self::Error> {
        if record.format != PUBLIC_KEY_FORMAT {
            return Err("unknown public key format");
        }
        let ml_dsa_65 =
            Base64::decode_vec(&record.ml_dsa_65).map_err(|_| "ML-DSA-65 key is not Base64")?;
        let ml_dsa_65 = EncodedVerifyingKey::<MlDsa65>::try_from(ml_dsa_65.as_slice())
            .map_err(|_| "ML-DSA-65 key has the wrong length")?;
        let ecdsa_p384 =
            Base64::decode_vec(&record.ecdsa_p384).map_err(|_| "P-384 key is not Base64")?;
        let ecdsa_p384 = ecdsa::VerifyingKey::from_sec1_bytes(&ecdsa_p384)
            .map_err(|_| "P-384 key is not a point on the curve")?;
        let key = Self::new(
            record.test_only,
            ml_dsa::VerifyingKey::decode(&ml_dsa_65),
            ecdsa_p384,
        );
        if key.id != record.id {
            return Err("the key id does not belong to the key");
        }
        Ok(key)
    }
}

pub struct SigningKey {
    public: PublicKey,
    ml_dsa_65: ml_dsa::SigningKey<MlDsa65>,
    ecdsa_p384: ecdsa::SigningKey,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SigningKeyRecord {
    format: String,
    id: KeyId,
    test_only: bool,
    ml_dsa_65_seed: Zeroizing<String>,
    ecdsa_p384_scalar: Zeroizing<String>,
}

impl SigningKey {
    pub fn generate<R: CryptoRng + ?Sized>(random: &mut R) -> Self {
        Self::generate_marked(random, false)
    }

    pub fn generate_test_only<R: CryptoRng + ?Sized>(random: &mut R) -> Self {
        Self::generate_marked(random, true)
    }

    fn generate_marked<R: CryptoRng + ?Sized>(random: &mut R, test_only: bool) -> Self {
        Self::new(
            test_only,
            ml_dsa::SigningKey::generate_from_rng(random),
            ecdsa::SigningKey::generate_from_rng(random),
        )
    }

    fn new(
        test_only: bool,
        ml_dsa_65: ml_dsa::SigningKey<MlDsa65>,
        ecdsa_p384: ecdsa::SigningKey,
    ) -> Self {
        Self {
            public: PublicKey::new(
                test_only,
                ml_dsa_65.verifying_key(),
                *ecdsa_p384.verifying_key(),
            ),
            ml_dsa_65,
            ecdsa_p384,
        }
    }

    pub fn public(&self) -> &PublicKey {
        &self.public
    }

    pub fn from_secret_json(json: &[u8]) -> Result<Self, Refusal> {
        const UNREADABLE: Refusal = Refusal::Unreadable("signing key");
        let record: SigningKeyRecord = serde_json::from_slice(json).map_err(|_| UNREADABLE)?;
        if record.format != SIGNING_KEY_FORMAT {
            return Err(UNREADABLE);
        }
        let seed =
            Zeroizing::new(Base64::decode_vec(&record.ml_dsa_65_seed).map_err(|_| UNREADABLE)?);
        let seed = Zeroizing::new(ml_dsa::Seed::try_from(seed.as_slice()).map_err(|_| UNREADABLE)?);
        let scalar =
            Zeroizing::new(Base64::decode_vec(&record.ecdsa_p384_scalar).map_err(|_| UNREADABLE)?);
        let key = Self::new(
            record.test_only,
            ml_dsa::SigningKey::from_seed(&seed),
            ecdsa::SigningKey::from_slice(&scalar).map_err(|_| UNREADABLE)?,
        );
        if key.public.id != record.id {
            return Err(UNREADABLE);
        }
        Ok(key)
    }

    pub fn to_secret_json(&self) -> Zeroizing<Vec<u8>> {
        let seed = Zeroizing::new(self.ml_dsa_65.to_seed());
        let scalar = Zeroizing::new(self.ecdsa_p384.to_bytes());
        let record = SigningKeyRecord {
            format: SIGNING_KEY_FORMAT.into(),
            id: self.public.id.clone(),
            test_only: self.public.test_only,
            ml_dsa_65_seed: Zeroizing::new(Base64::encode_string(&seed)),
            ecdsa_p384_scalar: Zeroizing::new(Base64::encode_string(&scalar)),
        };
        Zeroizing::new(serde_json::to_vec_pretty(&record).expect("a signing key is plain text"))
    }

    pub(crate) fn sign(&self, message: &[u8]) -> TwoSignatures {
        let first: ml_dsa::Signature<MlDsa65> = self.ml_dsa_65.sign(message);
        let second: ecdsa::Signature = self.ecdsa_p384.sign(message);
        TwoSignatures::new(self.public.id.clone(), &first.encode(), &second.to_bytes())
    }
}

impl fmt::Debug for SigningKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "SigningKey({}, secret not shown)", self.public.id)
    }
}
