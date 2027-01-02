/// Why a device did not act on what it heard or was asked.
#[cfg_attr(feature = "browser", wasm_bindgen::prelude::wasm_bindgen)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refusal {
    Malformed,
    UnknownVersion,
    NotForMe,
    NotPaired,
    NotGenuine,
    NoSession,
    Replayed,
    MessageMissing,
    TooLate,
    AheadOfTime,
    PairingClosed,
    NoRoom,
}
