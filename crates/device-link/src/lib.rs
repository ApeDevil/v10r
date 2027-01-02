//! A teaching model of how two small devices recognise each other over a radio anyone can use.
//!
//! A remote control and a garage door are the first example, a temperature sensor and its home hub
//! the second. Nobody should build a real lock from this crate without an independent review.

#![no_std]
#![cfg_attr(not(feature = "browser"), forbid(unsafe_code))]

#[cfg(feature = "simulation")]
extern crate alloc;

mod base;
mod household;
mod key_exchange;
mod message;
mod pairing;
mod portable;
mod protection;
mod refusal;
mod seal;

#[cfg(feature = "browser")]
pub mod browser;
#[cfg(feature = "simulation")]
pub mod simulation;

pub use base::{Base, MAX_PAIRED, PAIRING_WINDOW_MS};
pub use household::{
    Climate, Door, DoorCommand, DoorPosition, Garage, Hub, Remote, Sensor, Temperature,
};
pub use message::{DeviceId, Message, MessageKind, MESSAGE_CAPACITY, PAYLOAD_BYTES};
pub use pairing::Pairing;
pub use portable::{Portable, Reaction, ANSWER_WAIT_MS};
pub use protection::{Protection, Protections};
pub use refusal::Refusal;
pub use seal::{FRESH_FOR_MS, SESSION_MS};

/// What a portable device tells its base, in a fixed number of bytes so the length reveals nothing.
pub trait Payload: Copy {
    fn encode(self) -> [u8; PAYLOAD_BYTES];
    fn decode(bytes: [u8; PAYLOAD_BYTES]) -> Option<Self>;
}

/// What a base does with a payload it has accepted.
pub trait Purpose: Default {
    type Payload: Payload;
    fn carry_out(&mut self, sender: DeviceId, payload: Self::Payload);
}
