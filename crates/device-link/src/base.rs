use rand_core::CryptoRng;

use crate::key_exchange::{self, SharedSecrets};
use crate::seal::ReceivingSession;
use crate::{
    DeviceId, Message, MessageKind, Pairing, Payload, Protection, Protections, Purpose, Refusal,
};

/// How many portable devices one base remembers.
pub const MAX_PAIRED: usize = 8;
/// How long the pairing button stays in force, for one device.
pub const PAIRING_WINDOW_MS: u64 = 30_000;

pub(crate) struct PairedDevice {
    pub pairing: Pairing,
    pub confirmed: Option<ReceivingSession>,
    pub offered: Option<ReceivingSession>,
}

/// The fixed device that decides: it knows every paired device by its own key.
pub struct Base<U: Purpose> {
    purpose: U,
    protections: Protections,
    pub(crate) paired: [Option<PairedDevice>; MAX_PAIRED],
    pairing_allowed_at: Option<u64>,
}

impl<U: Purpose> Default for Base<U> {
    fn default() -> Self {
        Self::new()
    }
}

impl<U: Purpose> Base<U> {
    pub fn new() -> Self {
        Self::with_protections(Protections::all())
    }

    pub(crate) fn with_protections(protections: Protections) -> Self {
        Self {
            purpose: U::default(),
            protections,
            paired: [const { None }; MAX_PAIRED],
            pairing_allowed_at: None,
        }
    }

    pub fn purpose(&self) -> &U {
        &self.purpose
    }

    pub fn paired_devices(&self) -> impl Iterator<Item = DeviceId> + '_ {
        self.paired
            .iter()
            .flatten()
            .map(|paired| paired.pairing.device)
    }

    /// The deliberate action: a person presses the button on the base itself.
    pub fn press_pairing_button(&mut self, now: u64) {
        self.pairing_allowed_at = Some(now);
    }

    /// Hands a new key to the device held against the base's contact.
    pub fn pair<R: CryptoRng + ?Sized>(
        &mut self,
        now: u64,
        rng: &mut R,
    ) -> Result<Pairing, Refusal> {
        let allowed = self
            .pairing_allowed_at
            .is_some_and(|pressed| now.saturating_sub(pressed) <= PAIRING_WINDOW_MS);
        if self.protections.include(Protection::PairingConsent) && !allowed {
            return Err(Refusal::PairingClosed);
        }
        let free = self
            .paired
            .iter()
            .position(Option::is_none)
            .ok_or(Refusal::NoRoom)?;
        let device = loop {
            let candidate = DeviceId(rng.next_u32());
            if self.paired_devices().all(|device| device != candidate) {
                break candidate;
            }
        };
        self.pairing_allowed_at = None;
        let pairing = Pairing::generate(device, rng);
        self.paired[free] = Some(PairedDevice {
            pairing: pairing.copy(),
            confirmed: None,
            offered: None,
        });
        Ok(pairing)
    }

    /// Erases one device's key and sessions and leaves every other device alone.
    pub fn remove(&mut self, device: DeviceId) -> bool {
        self.paired
            .iter_mut()
            .find(|slot| {
                slot.as_ref()
                    .is_some_and(|paired| paired.pairing.device == device)
            })
            .and_then(Option::take)
            .is_some()
    }

    /// Acts on a genuine message and returns the answer to send back.
    pub fn receive<R: CryptoRng + ?Sized>(
        &mut self,
        now: u64,
        message: &Message,
        rng: &mut R,
    ) -> Result<Message, Refusal> {
        self.receive_with_secrets(now, message, rng)
            .map(|(answer, _)| answer)
    }

    pub(crate) fn receive_with_secrets<R: CryptoRng + ?Sized>(
        &mut self,
        now: u64,
        message: &Message,
        rng: &mut R,
    ) -> Result<(Message, Option<SharedSecrets>), Refusal> {
        self.forget_ended_sessions(now);
        let protections = self.protections;
        let paired = self
            .paired
            .iter_mut()
            .flatten()
            .find(|paired| paired.pairing.device == message.device())
            .ok_or(Refusal::NotPaired)?;
        match message.kind() {
            MessageKind::Hello => {
                let (welcome, keys, secrets) =
                    key_exchange::welcome(&paired.pairing, protections, message, now, rng)?;
                paired.offered = Some(ReceivingSession::new(keys, now));
                Ok((welcome, Some(secrets)))
            }
            MessageKind::Payload => {
                let (bytes, receipt) = paired.open(protections, now, message)?;
                let payload = U::Payload::decode(bytes).ok_or(Refusal::Malformed)?;
                self.purpose.carry_out(message.device(), payload);
                Ok((receipt, None))
            }
            MessageKind::Welcome | MessageKind::Receipt => Err(Refusal::NotForMe),
        }
    }

    /// Erases session keys that have served their time. A device calls this whenever it wakes up.
    pub fn forget_ended_sessions(&mut self, now: u64) {
        for paired in self.paired.iter_mut().flatten() {
            for session in [&mut paired.confirmed, &mut paired.offered] {
                if session
                    .as_ref()
                    .is_some_and(|session| session.has_ended(now))
                {
                    *session = None;
                }
            }
        }
    }
}

impl PairedDevice {
    /// An offered session replaces the confirmed one only once a genuine message arrives in it, so
    /// an old hello played again cannot end a running session.
    fn open(
        &mut self,
        protections: Protections,
        now: u64,
        message: &Message,
    ) -> Result<([u8; crate::PAYLOAD_BYTES], Message), Refusal> {
        if let Some(session) = self
            .confirmed
            .as_mut()
            .filter(|session| session.carries(message))
        {
            return session.open(protections, now, message);
        }
        let opened = self
            .offered
            .as_mut()
            .filter(|session| session.carries(message))
            .ok_or(Refusal::NoSession)?
            .open(protections, now, message)?;
        self.confirmed = self.offered.take();
        Ok(opened)
    }
}
