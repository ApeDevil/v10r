#[cfg_attr(feature = "browser", wasm_bindgen::prelude::wasm_bindgen)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Protection {
    Secrecy,
    Authentication,
    ReplayMemory,
    Integrity,
    Freshness,
    LossTolerance,
    PairingConsent,
    FreshExchange,
}

impl Protection {
    pub const ALL: [Self; 8] = [
        Self::Secrecy,
        Self::Authentication,
        Self::ReplayMemory,
        Self::Integrity,
        Self::Freshness,
        Self::LossTolerance,
        Self::PairingConsent,
        Self::FreshExchange,
    ];
}

/// The protections in force. Only the `simulation` feature can switch one off.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Protections(u8);

impl Protections {
    pub const fn all() -> Self {
        Self(u8::MAX)
    }

    #[cfg(feature = "simulation")]
    pub const fn without(self, protection: Protection) -> Self {
        Self(self.0 & !(1 << protection as u8))
    }

    pub const fn include(self, protection: Protection) -> bool {
        self.0 & (1 << protection as u8) != 0
    }
}

impl Default for Protections {
    fn default() -> Self {
        Self::all()
    }
}
