//! The garage simulation for JavaScript, one step per call.

use alloc::vec::Vec;

use wasm_bindgen::prelude::*;

use crate::simulation::{Arrival, Origin, Simulation, SWAP_OPEN_AND_CLOSE};
use crate::{
    DeviceId, DoorCommand, DoorPosition, Garage, MessageKind, Protection, Protections, Refusal,
};

#[wasm_bindgen]
pub struct GarageSimulation(Simulation<Garage>);

#[wasm_bindgen]
impl GarageSimulation {
    /// `without` lists the protections to switch off. The same 32-byte seed repeats the same run.
    #[wasm_bindgen(constructor)]
    pub fn new(seed: &[u8], without: Vec<Protection>) -> Result<Self, Refusal> {
        let seed = seed.try_into().map_err(|_| Refusal::Malformed)?;
        let protections = without
            .into_iter()
            .fold(Protections::all(), Protections::without);
        Ok(Self(Simulation::new(seed, protections)))
    }

    #[wasm_bindgen(getter)]
    pub fn now(&self) -> f64 {
        self.0.now() as f64
    }

    #[wasm_bindgen(getter)]
    pub fn door(&self) -> DoorPosition {
        self.0.purpose().position()
    }

    #[wasm_bindgen(getter)]
    pub fn remotes(&self) -> Vec<u32> {
        self.0
            .paired_devices()
            .into_iter()
            .map(|device| device.0)
            .collect()
    }

    #[wasm_bindgen(getter, js_name = messageCount)]
    pub fn message_count(&self) -> usize {
        self.0.air().len()
    }

    #[wasm_bindgen(js_name = messageKind)]
    pub fn message_kind(&self, index: usize) -> Option<MessageKind> {
        Some(self.0.air().get(index)?.message.kind())
    }

    #[wasm_bindgen(js_name = messageOrigin)]
    pub fn message_origin(&self, index: usize) -> Option<Origin> {
        Some(self.0.air().get(index)?.origin)
    }

    #[wasm_bindgen(js_name = messageSentAt)]
    pub fn message_sent_at(&self, index: usize) -> Option<f64> {
        Some(self.0.air().get(index)?.sent_at as f64)
    }

    #[wasm_bindgen(js_name = messageBytes)]
    pub fn message_bytes(&self, index: usize) -> Option<Vec<u8>> {
        Some(self.0.air().get(index)?.message.as_bytes().to_vec())
    }

    pub fn advance(&mut self, milliseconds: f64) {
        self.0.advance(milliseconds as u64);
    }

    #[wasm_bindgen(js_name = pressPairingButton)]
    pub fn press_pairing_button(&mut self) {
        self.0.press_pairing_button();
    }

    pub fn pair(&mut self) -> Result<u32, Refusal> {
        self.0.pair().map(|device| device.0)
    }

    pub fn remove(&mut self, remote: u32) -> bool {
        self.0.remove(DeviceId(remote))
    }

    pub fn transmit(&mut self, remote: u32, command: DoorCommand) -> Result<usize, Refusal> {
        self.0.transmit(DeviceId(remote), command)
    }

    /// The place of the answer on the radio, or nothing once the remote has its receipt.
    pub fn deliver(&mut self, index: usize) -> Result<Option<usize>, Refusal> {
        self.0.deliver(index).map(|arrival| match arrival {
            Arrival::Answered(answer) => Some(answer),
            Arrival::Confirmed => None,
        })
    }

    #[wasm_bindgen(js_name = swapOpenAndClose)]
    pub fn swap_open_and_close(&mut self, index: usize) -> Result<usize, Refusal> {
        self.0.change(index, SWAP_OPEN_AND_CLOSE)
    }

    pub fn forge(&mut self, remote: u32, command: DoorCommand) -> Result<(), Refusal> {
        self.0.forge(DeviceId(remote), command)
    }

    #[wasm_bindgen(js_name = pairSecretly)]
    pub fn pair_secretly(&mut self, command: DoorCommand) -> Result<(), Refusal> {
        self.0.pair_secretly(command)
    }

    #[wasm_bindgen(js_name = stealKeys)]
    pub fn steal_keys(&mut self, remote: u32) -> Result<(), Refusal> {
        self.0.steal_keys(DeviceId(remote))
    }

    pub fn eavesdrop(&self, index: usize) -> Option<DoorCommand> {
        self.0.eavesdrop(index)
    }
}
