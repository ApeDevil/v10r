use hkdf::Hkdf;
use hmac::{Hmac, KeyInit, Mac};
use ml_kem::kem::{Decapsulate, Encapsulate, Generate, KeyExport};
use ml_kem::ml_kem_768::{DecapsulationKey, EncapsulationKey};
use rand_core::CryptoRng;
use sha2::{Digest, Sha256};
use x25519_dalek::{PublicKey, ReusableSecret};
use zeroize::Zeroizing;

use crate::message::{MAC_BYTES, SESSION_ID_BYTES};
use crate::seal::SessionKeys;
use crate::{Message, MessageKind, Pairing, Protection, Protections, Refusal};

const HELLO_LABEL: &[u8] = b"v10r device-link 1 hello";
const WELCOME_LABEL: &[u8] = b"v10r device-link 1 welcome";
const TO_BASE_LABEL: &[u8] = b"v10r device-link 1 to base";
const TO_PORTABLE_LABEL: &[u8] = b"v10r device-link 1 to portable";
const SESSION_ID_LABEL: &[u8] = b"v10r device-link 1 session id";

const SHARED_SECRETS_BYTES: usize = 64;

/// The ML-KEM-768 secret followed by the X25519 secret, the order TLS uses for X25519MLKEM768.
pub(crate) type SharedSecrets = Zeroizing<[u8; SHARED_SECRETS_BYTES]>;

fn shared_secrets(lattice: &[u8], curve: &[u8; 32]) -> SharedSecrets {
    let mut secrets = Zeroizing::new([0; SHARED_SECRETS_BYTES]);
    secrets[..32].copy_from_slice(lattice);
    secrets[32..].copy_from_slice(curve);
    secrets
}

fn identity_secret(pairing: &Pairing, protections: Protections) -> Zeroizing<[u8; 32]> {
    Zeroizing::new(if protections.include(Protection::Authentication) {
        pairing.key
    } else {
        [0; 32]
    })
}

fn hello_mac(pairing: &Pairing, protections: Protections, hello: &Message) -> Hmac<Sha256> {
    let mut key = Zeroizing::new([0; 32]);
    expand(
        &Hkdf::<Sha256>::new(None, &*identity_secret(pairing, protections)),
        &[HELLO_LABEL],
        &mut *key,
    );
    mac_over(&key, hello.body())
}

fn mac_over(key: &[u8; 32], covered: &[u8]) -> Hmac<Sha256> {
    let mut mac = Hmac::<Sha256>::new_from_slice(key).expect("HMAC takes a key of any length");
    mac.update(covered);
    mac
}

fn expand(kdf: &Hkdf<Sha256>, info: &[&[u8]], output: &mut [u8]) {
    kdf.expand_multi_info(info, output)
        .expect("every derived value is far below the HKDF limit of 8160 bytes");
}

pub(crate) struct Agreement {
    pub keys: SessionKeys,
    welcome_key: Zeroizing<[u8; 32]>,
}

impl Agreement {
    pub(crate) fn derive(
        pairing: &Pairing,
        protections: Protections,
        hello: &Message,
        welcome: &Message,
        secrets: &SharedSecrets,
    ) -> Self {
        let transcript = Sha256::new()
            .chain_update(hello.as_bytes())
            .chain_update(welcome.body())
            .finalize();
        let fresh: &[u8] = if protections.include(Protection::FreshExchange) {
            &**secrets
        } else {
            &[]
        };
        let kdf = Hkdf::<Sha256>::new(Some(&*identity_secret(pairing, protections)), fresh);
        let mut welcome_key = Zeroizing::new([0; 32]);
        let mut to_base = [0; 32];
        let mut to_portable = [0; 32];
        let mut id = [0; SESSION_ID_BYTES];
        expand(&kdf, &[WELCOME_LABEL, &transcript], &mut *welcome_key);
        expand(&kdf, &[TO_BASE_LABEL, &transcript], &mut to_base);
        expand(&kdf, &[TO_PORTABLE_LABEL, &transcript], &mut to_portable);
        expand(&kdf, &[SESSION_ID_LABEL, &transcript], &mut id);
        Self {
            keys: SessionKeys::new(id, to_base, to_portable),
            welcome_key,
        }
    }
}

/// The portable device's half of a fresh exchange, kept only until the base answers.
pub(crate) struct Greeting {
    curve: ReusableSecret,
    lattice: DecapsulationKey,
    hello: Message,
}

impl Greeting {
    pub(crate) fn new<R: CryptoRng + ?Sized>(
        pairing: &Pairing,
        protections: Protections,
        mut rng: &mut R,
    ) -> Self {
        let curve = ReusableSecret::random_from_rng(&mut *rng);
        let lattice = DecapsulationKey::generate_from_rng(&mut rng);
        let mut hello = Message::new(
            MessageKind::Hello,
            pairing.device,
            &[
                PublicKey::from(&curve).as_bytes(),
                &lattice.encapsulation_key().to_bytes(),
            ],
        );
        let mac = hello_mac(pairing, protections, &hello);
        hello.set_mac(mac.finalize().into_bytes().into());
        Self {
            curve,
            lattice,
            hello,
        }
    }

    pub(crate) fn hello(&self) -> Message {
        self.hello.clone()
    }

    pub(crate) fn conclude(
        &self,
        pairing: &Pairing,
        protections: Protections,
        welcome: &Message,
    ) -> Result<SessionKeys, Refusal> {
        let curve = self
            .curve
            .diffie_hellman(&PublicKey::from(welcome.curve_share()));
        let lattice = self
            .lattice
            .decapsulate_slice(welcome.lattice_part())
            .map_err(|_| Refusal::Malformed)?;
        let secrets = shared_secrets(&Zeroizing::new(lattice)[..], curve.as_bytes());
        let agreement = Agreement::derive(pairing, protections, &self.hello, welcome, &secrets);
        mac_over(&agreement.welcome_key, welcome.body())
            .verify_slice(&welcome.mac())
            .map_err(|_| Refusal::NotGenuine)?;
        if !curve.was_contributory() {
            return Err(Refusal::Malformed);
        }
        Ok(agreement.keys)
    }
}

pub(crate) fn welcome<R: CryptoRng + ?Sized>(
    pairing: &Pairing,
    protections: Protections,
    hello: &Message,
    base_clock: u64,
    mut rng: &mut R,
) -> Result<(Message, SessionKeys, SharedSecrets), Refusal> {
    hello_mac(pairing, protections, hello)
        .verify_slice(&hello.mac())
        .map_err(|_| Refusal::NotGenuine)?;
    let lattice_key = hello
        .lattice_part()
        .try_into()
        .ok()
        .and_then(|key| EncapsulationKey::new(key).ok())
        .ok_or(Refusal::Malformed)?;
    let curve = ReusableSecret::random_from_rng(&mut *rng);
    let curve_secret = curve.diffie_hellman(&PublicKey::from(hello.curve_share()));
    if !curve_secret.was_contributory() {
        return Err(Refusal::Malformed);
    }
    let (ciphertext, lattice_secret) = lattice_key.encapsulate_with_rng(&mut rng);
    let secrets = shared_secrets(&Zeroizing::new(lattice_secret)[..], curve_secret.as_bytes());
    let mut welcome = Message::new(
        MessageKind::Welcome,
        pairing.device,
        &[
            PublicKey::from(&curve).as_bytes(),
            &ciphertext,
            &base_clock.to_be_bytes(),
        ],
    );
    let agreement = Agreement::derive(pairing, protections, hello, &welcome, &secrets);
    let mac: [u8; MAC_BYTES] = mac_over(&agreement.welcome_key, welcome.body())
        .finalize()
        .into_bytes()
        .into();
    welcome.set_mac(mac);
    Ok((welcome, agreement.keys, secrets))
}
