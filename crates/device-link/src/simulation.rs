//! The same library with an attacker on the radio and every protection switchable.

use alloc::vec::Vec;

use chacha20::ChaCha20Rng;
use rand_core::{Rng, SeedableRng};
use zeroize::Zeroizing;

use crate::key_exchange::{Agreement, SharedSecrets};
use crate::message::PAYLOAD_HEADER;
use crate::seal::SessionKeys;
use crate::{
    Base, DeviceId, Message, MessageKind, Pairing, Payload, Portable, Protections, Purpose,
    Reaction, Refusal, PAYLOAD_BYTES,
};

/// Turns the payload for open into the one for close and back.
pub const SWAP_OPEN_AND_CLOSE: [u8; PAYLOAD_BYTES] = [3, 0, 0, 0];

const CLOCK_SPREAD_MS: u64 = 1 << 32;

#[cfg_attr(feature = "browser", wasm_bindgen::prelude::wasm_bindgen)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Origin {
    Portable,
    Base,
    Attacker,
}

/// A message on the radio. It stays there, so it can arrive late, more than once or never.
#[derive(Clone, Debug)]
pub struct Transmission {
    pub message: Message,
    pub origin: Origin,
    pub sent_at: u64,
}

/// What came of a message that reached its receiver.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Arrival {
    Answered(usize),
    Confirmed,
}

struct PortableInTheField<P> {
    device: Portable<P>,
    clock_ahead_by: u64,
}

#[derive(Default)]
struct StolenMemory {
    pairing_keys: Vec<Pairing>,
    session_keys: Vec<SessionKeys>,
}

/// Every device, the radio between them and an attacker who hears all of it.
pub struct Simulation<U: Purpose> {
    protections: Protections,
    now: u64,
    rng: ChaCha20Rng,
    base: Base<U>,
    base_clock_ahead_by: u64,
    portables: Vec<PortableInTheField<U::Payload>>,
    air: Vec<Transmission>,
    stolen: StolenMemory,
    exchanged: Vec<SharedSecrets>,
}

impl<U: Purpose> Simulation<U> {
    pub fn new(seed: [u8; 32], protections: Protections) -> Self {
        let mut rng = ChaCha20Rng::from_seed(seed);
        Self {
            protections,
            now: 0,
            base: Base::with_protections(protections),
            base_clock_ahead_by: rng.next_u64() % CLOCK_SPREAD_MS,
            rng,
            portables: Vec::new(),
            air: Vec::new(),
            stolen: StolenMemory::default(),
            exchanged: Vec::new(),
        }
    }

    pub fn now(&self) -> u64 {
        self.now
    }

    pub fn purpose(&self) -> &U {
        self.base.purpose()
    }

    pub fn air(&self) -> &[Transmission] {
        &self.air
    }

    pub fn paired_devices(&self) -> Vec<DeviceId> {
        self.base.paired_devices().collect()
    }

    /// Time passes. Whatever is still on the radio waits with the attacker.
    pub fn advance(&mut self, milliseconds: u64) {
        self.now = self.now.saturating_add(milliseconds);
        self.base.forget_ended_sessions(self.base_clock());
        for portable in &mut self.portables {
            portable
                .device
                .forget_ended_session(self.now.saturating_add(portable.clock_ahead_by));
        }
    }

    pub fn press_pairing_button(&mut self) {
        self.base.press_pairing_button(self.base_clock());
    }

    /// Holds a new portable device against the base.
    pub fn pair(&mut self) -> Result<DeviceId, Refusal> {
        let pairing = self.base.pair(self.base_clock(), &mut self.rng)?;
        let device = pairing.device();
        self.portables.push(PortableInTheField {
            device: Portable::with_protections(pairing, self.protections),
            clock_ahead_by: self.rng.next_u64() % CLOCK_SPREAD_MS,
        });
        Ok(device)
    }

    pub fn pair_deliberately(&mut self) -> Result<DeviceId, Refusal> {
        self.press_pairing_button();
        self.pair()
    }

    pub fn remove(&mut self, device: DeviceId) -> bool {
        self.base.remove(device)
    }

    /// A person uses the device. Returns the place of its message on the radio.
    pub fn transmit(&mut self, device: DeviceId, payload: U::Payload) -> Result<usize, Refusal> {
        let portable = find(&mut self.portables, device)?;
        let clock = self.now.saturating_add(portable.clock_ahead_by);
        let message = portable.device.transmit(clock, payload, &mut self.rng);
        Ok(self.put_on_air(Origin::Portable, message))
    }

    /// Lets a message reach whoever it is meant for. An answer joins the radio.
    pub fn deliver(&mut self, index: usize) -> Result<Arrival, Refusal> {
        let message = self.heard(index)?;
        match message.kind() {
            MessageKind::Hello | MessageKind::Payload => self.deliver_to_base(&message),
            MessageKind::Welcome | MessageKind::Receipt => {
                let portable = find(&mut self.portables, message.device())?;
                let clock = self.now.saturating_add(portable.clock_ahead_by);
                match portable.device.receive(clock, &message)? {
                    Reaction::Send(next) => {
                        Ok(Arrival::Answered(self.put_on_air(Origin::Portable, next)))
                    }
                    Reaction::Confirmed => Ok(Arrival::Confirmed),
                }
            }
        }
    }

    /// Delivers a message and every answer that follows from it.
    pub fn deliver_all(&mut self, mut index: usize) -> Result<(), Refusal> {
        while let Arrival::Answered(next) = self.deliver(index)? {
            index = next;
        }
        Ok(())
    }

    pub fn use_undisturbed(
        &mut self,
        device: DeviceId,
        payload: U::Payload,
    ) -> Result<(), Refusal> {
        let index = self.transmit(device, payload)?;
        self.deliver_all(index)
    }

    /// Attack: sends a recorded payload again with some of its bits flipped.
    pub fn change(&mut self, index: usize, flips: [u8; PAYLOAD_BYTES]) -> Result<usize, Refusal> {
        let mut message = self.heard(index)?;
        if message.kind() != MessageKind::Payload {
            return Err(Refusal::Malformed);
        }
        let mut payload: [u8; PAYLOAD_BYTES] = message.field(PAYLOAD_HEADER);
        for (byte, flip) in payload.iter_mut().zip(flips) {
            *byte ^= flip;
        }
        message.replace(PAYLOAD_HEADER, &payload);
        Ok(self.put_on_air(Origin::Attacker, message))
    }

    /// Attack: talks to the base in a paired device's name with a key made up on the spot.
    pub fn forge(&mut self, device: DeviceId, payload: U::Payload) -> Result<(), Refusal> {
        let invented = Pairing::generate(device, &mut self.rng);
        self.talk_as(invented, payload)
    }

    /// Attack: holds a device of its own against the base while nobody has pressed the button.
    pub fn pair_secretly(&mut self, payload: U::Payload) -> Result<(), Refusal> {
        let pairing = self.base.pair(self.base_clock(), &mut self.rng)?;
        self.talk_as(pairing, payload)
    }

    /// Attack: copies every key a paired device and its base hold at this moment.
    pub fn steal_keys(&mut self, device: DeviceId) -> Result<(), Refusal> {
        let portable = find(&mut self.portables, device)?;
        self.stolen
            .pairing_keys
            .push(portable.device.pairing.copy());
        if let Some(session) = &portable.device.session {
            self.stolen.session_keys.push(session.keys.copy());
        }
        for paired in self.base.paired.iter().flatten() {
            if paired.pairing.device == device {
                for session in paired.confirmed.iter().chain(&paired.offered) {
                    self.stolen.session_keys.push(session.keys.copy());
                }
            }
        }
        Ok(())
    }

    /// Attack: reads a recorded payload, first as it is, then with every stolen key and with every
    /// key that follows from a stolen key and the recorded messages.
    pub fn eavesdrop(&self, index: usize) -> Option<U::Payload> {
        let message = &self.air.get(index)?.message;
        if message.kind() != MessageKind::Payload {
            return None;
        }
        let unknown_secrets = Zeroizing::new([0; 64]);
        U::Payload::decode(message.field(PAYLOAD_HEADER))
            .or_else(|| {
                self.stolen
                    .session_keys
                    .iter()
                    .find_map(|keys| self.open_with(keys, message))
            })
            .or_else(|| self.open_with_rebuilt_keys(message, &unknown_secrets))
    }

    /// Attack: as `eavesdrop`, for an attacker who has also broken one half of every recorded
    /// exchange and knows its shared secret.
    pub fn eavesdrop_with_broken_half(
        &self,
        index: usize,
        broken: ExchangeHalf,
    ) -> Option<U::Payload> {
        let message = &self.air.get(index)?.message;
        self.exchanged.iter().find_map(|secrets| {
            let mut known = Zeroizing::new([0; 64]);
            let half = match broken {
                ExchangeHalf::Lattice => 0..32,
                ExchangeHalf::Curve => 32..64,
                ExchangeHalf::Both => 0..64,
            };
            known[half.clone()].copy_from_slice(&secrets[half]);
            self.open_with_rebuilt_keys(message, &known)
        })
    }

    fn open_with_rebuilt_keys(
        &self,
        message: &Message,
        secrets: &SharedSecrets,
    ) -> Option<U::Payload> {
        let recorded = |kind| {
            self.air
                .iter()
                .map(|transmission| &transmission.message)
                .filter(move |recorded| {
                    recorded.kind() == kind && recorded.device() == message.device()
                })
        };
        self.stolen
            .pairing_keys
            .iter()
            .filter(|pairing| pairing.device == message.device())
            .find_map(|pairing| {
                recorded(MessageKind::Hello).find_map(|hello| {
                    recorded(MessageKind::Welcome).find_map(|welcome| {
                        let agreement =
                            Agreement::derive(pairing, self.protections, hello, welcome, secrets);
                        self.open_with(&agreement.keys, message)
                    })
                })
            })
    }

    fn open_with(&self, keys: &SessionKeys, message: &Message) -> Option<U::Payload> {
        keys.open_payload(self.protections, message)
            .ok()
            .and_then(U::Payload::decode)
    }

    fn talk_as(&mut self, pairing: Pairing, payload: U::Payload) -> Result<(), Refusal> {
        let mut impostor = Portable::with_protections(pairing, self.protections);
        let hello = impostor.transmit(self.now, payload, &mut self.rng);
        let mut next = self.put_on_air(Origin::Attacker, hello);
        while let Arrival::Answered(answer) = self.deliver(next)? {
            let answer = self.heard(answer)?;
            match impostor.receive(self.now, &answer)? {
                Reaction::Send(message) => next = self.put_on_air(Origin::Attacker, message),
                Reaction::Confirmed => break,
            }
        }
        Ok(())
    }

    fn deliver_to_base(&mut self, message: &Message) -> Result<Arrival, Refusal> {
        let clock = self.base_clock();
        let (answer, secrets) = self
            .base
            .receive_with_secrets(clock, message, &mut self.rng)?;
        self.exchanged.extend(secrets);
        Ok(Arrival::Answered(self.put_on_air(Origin::Base, answer)))
    }

    fn put_on_air(&mut self, origin: Origin, message: Message) -> usize {
        self.air.push(Transmission {
            message,
            origin,
            sent_at: self.now,
        });
        self.air.len() - 1
    }

    fn heard(&self, index: usize) -> Result<Message, Refusal> {
        let transmission = self.air.get(index).ok_or(Refusal::Malformed)?;
        Message::from_bytes(transmission.message.as_bytes())
    }

    fn base_clock(&self) -> u64 {
        self.now.saturating_add(self.base_clock_ahead_by)
    }
}

/// The part of the exchange an attacker is assumed to have broken.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ExchangeHalf {
    Lattice,
    Curve,
    Both,
}

fn find<P: Payload>(
    portables: &mut [PortableInTheField<P>],
    device: DeviceId,
) -> Result<&mut PortableInTheField<P>, Refusal> {
    portables
        .iter_mut()
        .find(|portable| portable.device.device() == device)
        .ok_or(Refusal::NotPaired)
}
