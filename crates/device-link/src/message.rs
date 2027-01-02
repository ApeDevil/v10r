use crate::Refusal;

pub(crate) const VERSION: u8 = 1;
pub(crate) const CURVE_SHARE_BYTES: usize = 32;
pub(crate) const LATTICE_KEY_BYTES: usize = 1184;
pub(crate) const LATTICE_CIPHERTEXT_BYTES: usize = 1088;
pub(crate) const MAC_BYTES: usize = 32;
pub(crate) const TAG_BYTES: usize = 16;
pub(crate) const SESSION_ID_BYTES: usize = 8;
pub const PAYLOAD_BYTES: usize = 4;

const PREFIX: usize = 6;
const HELLO_BODY: usize = PREFIX + CURVE_SHARE_BYTES + LATTICE_KEY_BYTES;
const WELCOME_BODY: usize = PREFIX + CURVE_SHARE_BYTES + LATTICE_CIPHERTEXT_BYTES + 8;
pub(crate) const PAYLOAD_HEADER: usize = PREFIX + SESSION_ID_BYTES + 8 + 8;
pub(crate) const RECEIPT_HEADER: usize = PREFIX + SESSION_ID_BYTES + 8;

/// The longest message, a hello.
pub const MESSAGE_CAPACITY: usize = HELLO_BODY + MAC_BYTES;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct DeviceId(pub u32);

#[cfg_attr(feature = "browser", wasm_bindgen::prelude::wasm_bindgen)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum MessageKind {
    Hello = 1,
    Welcome = 2,
    Payload = 3,
    Receipt = 4,
}

impl MessageKind {
    const fn length(self) -> usize {
        match self {
            Self::Hello => HELLO_BODY + MAC_BYTES,
            Self::Welcome => WELCOME_BODY + MAC_BYTES,
            Self::Payload => PAYLOAD_HEADER + PAYLOAD_BYTES + TAG_BYTES,
            Self::Receipt => RECEIPT_HEADER + TAG_BYTES,
        }
    }
}

/// One message as it travels: version, kind and device id in the open, then what its kind carries.
#[derive(Clone, PartialEq, Eq)]
pub struct Message {
    kind: MessageKind,
    bytes: [u8; MESSAGE_CAPACITY],
}

impl core::fmt::Debug for Message {
    fn fmt(&self, formatter: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        write!(formatter, "{:?} of {} bytes", self.kind, self.kind.length())
    }
}

impl Message {
    pub(crate) fn new(kind: MessageKind, device: DeviceId, parts: &[&[u8]]) -> Self {
        let mut bytes = [0; MESSAGE_CAPACITY];
        bytes[0] = VERSION;
        bytes[1] = kind as u8;
        bytes[2..PREFIX].copy_from_slice(&device.0.to_be_bytes());
        let mut end = PREFIX;
        for part in parts {
            bytes[end..end + part.len()].copy_from_slice(part);
            end += part.len();
        }
        debug_assert!(end <= kind.length());
        Self { kind, bytes }
    }

    pub fn from_bytes(heard: &[u8]) -> Result<Self, Refusal> {
        let [version, kind, ..] = heard else {
            return Err(Refusal::Malformed);
        };
        if *version != VERSION {
            return Err(Refusal::UnknownVersion);
        }
        let kind = match kind {
            1 => MessageKind::Hello,
            2 => MessageKind::Welcome,
            3 => MessageKind::Payload,
            4 => MessageKind::Receipt,
            _ => return Err(Refusal::Malformed),
        };
        if heard.len() != kind.length() {
            return Err(Refusal::Malformed);
        }
        let mut bytes = [0; MESSAGE_CAPACITY];
        bytes[..heard.len()].copy_from_slice(heard);
        Ok(Self { kind, bytes })
    }

    pub fn as_bytes(&self) -> &[u8] {
        &self.bytes[..self.kind.length()]
    }

    pub fn kind(&self) -> MessageKind {
        self.kind
    }

    pub fn device(&self) -> DeviceId {
        DeviceId(u32::from_be_bytes(self.field(2)))
    }

    pub(crate) fn field<const N: usize>(&self, start: usize) -> [u8; N] {
        let mut field = [0; N];
        field.copy_from_slice(&self.bytes[start..start + N]);
        field
    }

    pub(crate) fn replace(&mut self, start: usize, part: &[u8]) {
        self.bytes[start..start + part.len()].copy_from_slice(part);
    }

    pub(crate) fn curve_share(&self) -> [u8; CURVE_SHARE_BYTES] {
        self.field(PREFIX)
    }

    pub(crate) fn lattice_part(&self) -> &[u8] {
        let end = match self.kind {
            MessageKind::Hello => HELLO_BODY,
            _ => WELCOME_BODY - 8,
        };
        &self.bytes[PREFIX + CURVE_SHARE_BYTES..end]
    }

    pub(crate) fn base_clock(&self) -> u64 {
        u64::from_be_bytes(self.field(WELCOME_BODY - 8))
    }

    pub(crate) fn body(&self) -> &[u8] {
        &self.bytes[..self.body_length()]
    }

    pub(crate) fn mac(&self) -> [u8; MAC_BYTES] {
        self.field(self.body_length())
    }

    pub(crate) fn set_mac(&mut self, mac: [u8; MAC_BYTES]) {
        self.replace(self.body_length(), &mac);
    }

    fn body_length(&self) -> usize {
        match self.kind {
            MessageKind::Hello => HELLO_BODY,
            MessageKind::Welcome => WELCOME_BODY,
            MessageKind::Payload => PAYLOAD_HEADER,
            MessageKind::Receipt => RECEIPT_HEADER,
        }
    }

    pub(crate) fn session_id(&self) -> [u8; SESSION_ID_BYTES] {
        self.field(PREFIX)
    }

    pub(crate) fn counter(&self) -> u64 {
        u64::from_be_bytes(self.field(PREFIX + SESSION_ID_BYTES))
    }

    pub(crate) fn sent_at(&self) -> u64 {
        u64::from_be_bytes(self.field(PREFIX + SESSION_ID_BYTES + 8))
    }

    pub(crate) fn tag(&self) -> [u8; TAG_BYTES] {
        self.field(self.kind.length() - TAG_BYTES)
    }

    pub(crate) fn set_tag(&mut self, tag: [u8; TAG_BYTES]) {
        self.replace(self.kind.length() - TAG_BYTES, &tag);
    }
}
