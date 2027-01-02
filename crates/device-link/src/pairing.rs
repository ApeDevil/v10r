use rand_core::CryptoRng;
use zeroize::{Zeroize, ZeroizeOnDrop};

use crate::DeviceId;

/// The secret one portable device shares with its base. It passes over a contact, never by radio.
#[derive(Zeroize, ZeroizeOnDrop)]
pub struct Pairing {
    #[zeroize(skip)]
    pub(crate) device: DeviceId,
    pub(crate) key: [u8; 32],
}

impl Pairing {
    pub(crate) fn generate<R: CryptoRng + ?Sized>(device: DeviceId, rng: &mut R) -> Self {
        let mut key = [0; 32];
        rng.fill_bytes(&mut key);
        Self { device, key }
    }

    pub(crate) fn copy(&self) -> Self {
        Self {
            device: self.device,
            key: self.key,
        }
    }

    pub fn device(&self) -> DeviceId {
        self.device
    }
}

impl core::fmt::Debug for Pairing {
    fn fmt(&self, formatter: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        write!(formatter, "Pairing of {:?}", self.device)
    }
}
