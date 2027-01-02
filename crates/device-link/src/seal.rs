use chacha20poly1305::aead::AeadInOut;
use chacha20poly1305::{ChaCha20Poly1305, KeyInit};
use zeroize::{Zeroize, ZeroizeOnDrop};

use crate::message::{PAYLOAD_BYTES, PAYLOAD_HEADER, SESSION_ID_BYTES, TAG_BYTES};
use crate::{DeviceId, Message, MessageKind, Protection, Protections, Refusal};

/// How long after sending a message is still acted on.
pub const FRESH_FOR_MS: u64 = 2_000;
/// How long one set of session keys lives before both devices erase it.
pub const SESSION_MS: u64 = 600_000;
const CLOCK_TOLERANCE_MS: u64 = 100;

const COVERED_PAYLOAD_NONCE: u8 = 0;
const UNCOVERED_PAYLOAD_NONCE: u8 = 1;
const RECEIPT_NONCE: u8 = 2;

#[derive(Zeroize, ZeroizeOnDrop)]
pub(crate) struct SessionKeys {
    id: [u8; SESSION_ID_BYTES],
    to_base: [u8; 32],
    to_portable: [u8; 32],
}

fn nonce(use_case: u8, counter: u64) -> [u8; 12] {
    let mut nonce = [0; 12];
    nonce[0] = use_case;
    nonce[4..].copy_from_slice(&counter.to_be_bytes());
    nonce
}

fn encrypt(key: &[u8; 32], nonce: [u8; 12], covered: &[u8], text: &mut [u8]) -> [u8; TAG_BYTES] {
    ChaCha20Poly1305::new(&(*key).into())
        .encrypt_inout_detached(&nonce.into(), covered, text.into())
        .expect("a payload is far below the cipher's length limit")
        .into()
}

fn decrypt(
    key: &[u8; 32],
    nonce: [u8; 12],
    covered: &[u8],
    text: &mut [u8],
    tag: [u8; TAG_BYTES],
) -> Result<(), Refusal> {
    ChaCha20Poly1305::new(&(*key).into())
        .decrypt_inout_detached(&nonce.into(), covered, text.into(), &tag.into())
        .map_err(|_| Refusal::NotGenuine)
}

impl SessionKeys {
    pub(crate) fn new(
        id: [u8; SESSION_ID_BYTES],
        to_base: [u8; 32],
        to_portable: [u8; 32],
    ) -> Self {
        Self {
            id,
            to_base,
            to_portable,
        }
    }

    #[cfg(feature = "simulation")]
    pub(crate) fn copy(&self) -> Self {
        Self::new(self.id, self.to_base, self.to_portable)
    }

    pub(crate) fn seal_payload(
        &self,
        protections: Protections,
        device: DeviceId,
        counter: u64,
        sent_at: u64,
        mut payload: [u8; PAYLOAD_BYTES],
    ) -> Message {
        let mut message = Message::new(
            MessageKind::Payload,
            device,
            &[&self.id, &counter.to_be_bytes(), &sent_at.to_be_bytes()],
        );
        let secret = protections.include(Protection::Secrecy);
        let covered_nonce = nonce(COVERED_PAYLOAD_NONCE, counter);
        let tag = match (protections.include(Protection::Integrity), secret) {
            (true, true) => encrypt(&self.to_base, covered_nonce, message.body(), &mut payload),
            (true, false) => encrypt(
                &self.to_base,
                covered_nonce,
                &header_with(&message, payload),
                &mut [],
            ),
            (false, _) => {
                if secret {
                    self.cipher_without_tag(counter, &mut payload);
                }
                encrypt(&self.to_base, covered_nonce, message.body(), &mut [])
            }
        };
        message.replace(PAYLOAD_HEADER, &payload);
        message.set_tag(tag);
        message
    }

    pub(crate) fn open_payload(
        &self,
        protections: Protections,
        message: &Message,
    ) -> Result<[u8; PAYLOAD_BYTES], Refusal> {
        let counter = message.counter();
        let covered_nonce = nonce(COVERED_PAYLOAD_NONCE, counter);
        let secret = protections.include(Protection::Secrecy);
        let mut payload: [u8; PAYLOAD_BYTES] = message.field(PAYLOAD_HEADER);
        match (protections.include(Protection::Integrity), secret) {
            (true, true) => decrypt(
                &self.to_base,
                covered_nonce,
                message.body(),
                &mut payload,
                message.tag(),
            )?,
            (true, false) => decrypt(
                &self.to_base,
                covered_nonce,
                &header_with(message, payload),
                &mut [],
                message.tag(),
            )?,
            (false, _) => {
                decrypt(
                    &self.to_base,
                    covered_nonce,
                    message.body(),
                    &mut [],
                    message.tag(),
                )?;
                if secret {
                    self.cipher_without_tag(counter, &mut payload);
                }
            }
        }
        Ok(payload)
    }

    /// Encrypts and, because the cipher adds the same key stream both ways, also decrypts.
    fn cipher_without_tag(&self, counter: u64, payload: &mut [u8; PAYLOAD_BYTES]) {
        let _ = encrypt(
            &self.to_base,
            nonce(UNCOVERED_PAYLOAD_NONCE, counter),
            &[],
            payload,
        );
    }

    fn receipt(&self, device: DeviceId, counter: u64) -> Message {
        let mut receipt = Message::new(
            MessageKind::Receipt,
            device,
            &[&self.id, &counter.to_be_bytes()],
        );
        let tag = encrypt(
            &self.to_portable,
            nonce(RECEIPT_NONCE, counter),
            receipt.body(),
            &mut [],
        );
        receipt.set_tag(tag);
        receipt
    }
}

fn header_with(
    message: &Message,
    payload: [u8; PAYLOAD_BYTES],
) -> [u8; PAYLOAD_HEADER + PAYLOAD_BYTES] {
    let mut covered = [0; PAYLOAD_HEADER + PAYLOAD_BYTES];
    covered[..PAYLOAD_HEADER].copy_from_slice(message.body());
    covered[PAYLOAD_HEADER..].copy_from_slice(&payload);
    covered
}

pub(crate) struct SendingSession {
    pub keys: SessionKeys,
    opened_at: u64,
    base_clock_at_opening: u64,
    counter: u64,
    unanswered_since: Option<u64>,
}

impl SendingSession {
    pub(crate) fn new(keys: SessionKeys, now: u64, base_clock: u64) -> Self {
        Self {
            keys,
            opened_at: now,
            base_clock_at_opening: base_clock,
            counter: 0,
            unanswered_since: None,
        }
    }

    pub(crate) fn has_ended(&self, now: u64) -> bool {
        now.saturating_sub(self.opened_at) >= SESSION_MS - FRESH_FOR_MS
    }

    pub(crate) fn silent_for(&self, now: u64) -> u64 {
        self.unanswered_since
            .map_or(0, |since| now.saturating_sub(since))
    }

    pub(crate) fn seal(
        &mut self,
        protections: Protections,
        device: DeviceId,
        now: u64,
        payload: [u8; PAYLOAD_BYTES],
    ) -> Message {
        self.counter += 1;
        self.unanswered_since.get_or_insert(now);
        let sent_at = self.base_clock_at_opening + now.saturating_sub(self.opened_at);
        self.keys
            .seal_payload(protections, device, self.counter, sent_at, payload)
    }

    pub(crate) fn accept_receipt(&mut self, receipt: &Message) -> Result<(), Refusal> {
        if receipt.session_id() != self.keys.id {
            return Err(Refusal::NoSession);
        }
        decrypt(
            &self.keys.to_portable,
            nonce(RECEIPT_NONCE, receipt.counter()),
            receipt.body(),
            &mut [],
            receipt.tag(),
        )?;
        if receipt.counter() == self.counter {
            self.unanswered_since = None;
        }
        Ok(())
    }
}

pub(crate) struct ReceivingSession {
    pub keys: SessionKeys,
    opened_at: u64,
    last_counter: u64,
}

impl ReceivingSession {
    pub(crate) fn new(keys: SessionKeys, now: u64) -> Self {
        Self {
            keys,
            opened_at: now,
            last_counter: 0,
        }
    }

    pub(crate) fn has_ended(&self, now: u64) -> bool {
        now.saturating_sub(self.opened_at) >= SESSION_MS
    }

    pub(crate) fn carries(&self, message: &Message) -> bool {
        self.keys.id == message.session_id()
    }

    pub(crate) fn open(
        &mut self,
        protections: Protections,
        now: u64,
        message: &Message,
    ) -> Result<([u8; PAYLOAD_BYTES], Message), Refusal> {
        let payload = self.keys.open_payload(protections, message)?;
        let counter = message.counter();
        if protections.include(Protection::ReplayMemory) && counter <= self.last_counter {
            return Err(Refusal::Replayed);
        }
        if !protections.include(Protection::LossTolerance) && counter > self.last_counter + 1 {
            return Err(Refusal::MessageMissing);
        }
        if protections.include(Protection::Freshness) {
            if now.saturating_sub(message.sent_at()) > FRESH_FOR_MS {
                return Err(Refusal::TooLate);
            }
            if message.sent_at().saturating_sub(now) > CLOCK_TOLERANCE_MS {
                return Err(Refusal::AheadOfTime);
            }
        }
        self.last_counter = self.last_counter.max(counter);
        Ok((payload, self.keys.receipt(message.device(), counter)))
    }
}
