use crate::{Base, DeviceId, Payload, Portable, Purpose, PAYLOAD_BYTES};

pub type Remote = Portable<DoorCommand>;
pub type Door = Base<Garage>;
pub type Sensor = Portable<Temperature>;
pub type Hub = Base<Climate>;

/// Open and close are separate commands, so one that arrives twice changes nothing.
#[cfg_attr(feature = "browser", wasm_bindgen::prelude::wasm_bindgen)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DoorCommand {
    Open,
    Close,
}

impl Payload for DoorCommand {
    fn encode(self) -> [u8; PAYLOAD_BYTES] {
        match self {
            Self::Open => [1, 0, 0, 0],
            Self::Close => [2, 0, 0, 0],
        }
    }

    fn decode(bytes: [u8; PAYLOAD_BYTES]) -> Option<Self> {
        match bytes {
            [1, 0, 0, 0] => Some(Self::Open),
            [2, 0, 0, 0] => Some(Self::Close),
            _ => None,
        }
    }
}

#[cfg_attr(feature = "browser", wasm_bindgen::prelude::wasm_bindgen)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum DoorPosition {
    Open,
    #[default]
    Closed,
}

#[derive(Debug, Default)]
pub struct Garage {
    position: DoorPosition,
}

impl Garage {
    pub fn position(&self) -> DoorPosition {
        self.position
    }
}

impl Purpose for Garage {
    type Payload = DoorCommand;

    fn carry_out(&mut self, _sender: DeviceId, command: DoorCommand) {
        self.position = match command {
            DoorCommand::Open => DoorPosition::Open,
            DoorCommand::Close => DoorPosition::Closed,
        };
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Temperature {
    pub hundredths_of_celsius: i16,
}

impl Payload for Temperature {
    fn encode(self) -> [u8; PAYLOAD_BYTES] {
        let [high, low] = self.hundredths_of_celsius.to_be_bytes();
        [high, low, 0, 0]
    }

    fn decode(bytes: [u8; PAYLOAD_BYTES]) -> Option<Self> {
        match bytes {
            [high, low, 0, 0] => Some(Self {
                hundredths_of_celsius: i16::from_be_bytes([high, low]),
            }),
            _ => None,
        }
    }
}

#[derive(Debug, Default)]
pub struct Climate {
    latest: Option<(DeviceId, Temperature)>,
}

impl Climate {
    pub fn latest(&self) -> Option<(DeviceId, Temperature)> {
        self.latest
    }
}

impl Purpose for Climate {
    type Payload = Temperature;

    fn carry_out(&mut self, sender: DeviceId, temperature: Temperature) {
        self.latest = Some((sender, temperature));
    }
}
