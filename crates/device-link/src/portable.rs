use rand_core::CryptoRng;

use crate::key_exchange::Greeting;
use crate::seal::SendingSession;
use crate::{Message, MessageKind, Pairing, Payload, Protection, Protections, Refusal};

/// How long a portable device waits for an answer before it treats the message as lost.
pub const ANSWER_WAIT_MS: u64 = 1_000;

struct PendingGreeting<P> {
    greeting: Greeting,
    started_at: u64,
    payload: P,
}

/// The small device a person carries or places somewhere. It starts every conversation.
pub struct Portable<P> {
    pub(crate) pairing: Pairing,
    protections: Protections,
    pending: Option<PendingGreeting<P>>,
    pub(crate) session: Option<SendingSession>,
}

/// What a portable device does after hearing a genuine answer.
#[derive(Debug)]
#[allow(clippy::large_enum_variant)]
pub enum Reaction {
    Send(Message),
    Confirmed,
}

impl<P: Payload> Portable<P> {
    pub fn new(pairing: Pairing) -> Self {
        Self::with_protections(pairing, Protections::all())
    }

    pub(crate) fn with_protections(pairing: Pairing, protections: Protections) -> Self {
        Self {
            pairing,
            protections,
            pending: None,
            session: None,
        }
    }

    pub fn device(&self) -> crate::DeviceId {
        self.pairing.device
    }

    /// The message to send now: the payload itself in a running session, otherwise a hello that
    /// keeps the payload back until the base has answered.
    pub fn transmit<R: CryptoRng + ?Sized>(
        &mut self,
        now: u64,
        payload: P,
        rng: &mut R,
    ) -> Message {
        self.forget_ended_session(now);
        if let Some(session) = &mut self.session {
            return session.seal(self.protections, self.pairing.device, now, payload.encode());
        }
        let greeting = Greeting::new(&self.pairing, self.protections, rng);
        let hello = greeting.hello();
        self.pending = Some(PendingGreeting {
            greeting,
            started_at: now,
            payload,
        });
        hello
    }

    pub fn receive(&mut self, now: u64, message: &Message) -> Result<Reaction, Refusal> {
        if message.device() != self.pairing.device {
            return Err(Refusal::NotForMe);
        }
        match message.kind() {
            MessageKind::Welcome => self.receive_welcome(now, message),
            MessageKind::Receipt => {
                let session = self.session.as_mut().ok_or(Refusal::NoSession)?;
                session.accept_receipt(message)?;
                Ok(Reaction::Confirmed)
            }
            MessageKind::Hello | MessageKind::Payload => Err(Refusal::NotForMe),
        }
    }

    fn receive_welcome(&mut self, now: u64, welcome: &Message) -> Result<Reaction, Refusal> {
        let pending = self.pending.as_ref().ok_or(Refusal::NoSession)?;
        let keys = pending
            .greeting
            .conclude(&self.pairing, self.protections, welcome)?;
        let waited = now.saturating_sub(pending.started_at);
        let payload = pending.payload;
        self.pending = None;
        if self.protections.include(Protection::Freshness) && waited > ANSWER_WAIT_MS {
            return Err(Refusal::TooLate);
        }
        let mut session = SendingSession::new(keys, now, welcome.base_clock());
        let message = session.seal(self.protections, self.pairing.device, now, payload.encode());
        self.session = Some(session);
        Ok(Reaction::Send(message))
    }

    /// Erases session keys that are no longer used. A device calls this whenever it wakes up.
    pub fn forget_ended_session(&mut self, now: u64) {
        let restarts_after_silence = self.protections.include(Protection::LossTolerance);
        if self.session.as_ref().is_some_and(|session| {
            session.has_ended(now)
                || (restarts_after_silence && session.silent_for(now) > ANSWER_WAIT_MS)
        }) {
            self.session = None;
        }
    }
}
