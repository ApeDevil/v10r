//! Every attack twice: it succeeds without its protection and fails with it, all others being on.

use v10r_device_link::simulation::{Arrival, ExchangeHalf, Simulation, SWAP_OPEN_AND_CLOSE};
use v10r_device_link::{
    Climate, DeviceId, DoorCommand, DoorPosition, Garage, Message, MessageKind, Protection,
    Protections, Purpose, Refusal, Temperature, FRESH_FOR_MS, PAIRING_WINDOW_MS, SESSION_MS,
};

const SEED: [u8; 32] = [7; 32];

trait Household: Purpose {
    const WANTED: Self::Payload;
    const USUAL: Self::Payload;
    const FLIPS: [u8; 4];
    fn shows_wanted(&self) -> bool;
    fn is_wanted(payload: Self::Payload) -> bool;
}

impl Household for Garage {
    const WANTED: DoorCommand = DoorCommand::Open;
    const USUAL: DoorCommand = DoorCommand::Close;
    const FLIPS: [u8; 4] = SWAP_OPEN_AND_CLOSE;
    fn shows_wanted(&self) -> bool {
        self.position() == DoorPosition::Open
    }
    fn is_wanted(command: DoorCommand) -> bool {
        command == Self::WANTED
    }
}

const FROST: Temperature = Temperature {
    hundredths_of_celsius: -1_250,
};
const ROOM: Temperature = Temperature {
    hundredths_of_celsius: 2_150,
};

impl Household for Climate {
    const WANTED: Temperature = FROST;
    const USUAL: Temperature = ROOM;
    const FLIPS: [u8; 4] = {
        let [a, b] = FROST.hundredths_of_celsius.to_be_bytes();
        let [c, d] = ROOM.hundredths_of_celsius.to_be_bytes();
        [a ^ c, b ^ d, 0, 0]
    };
    fn shows_wanted(&self) -> bool {
        self.latest()
            .is_some_and(|(_, temperature)| temperature == FROST)
    }
    fn is_wanted(temperature: Temperature) -> bool {
        temperature == FROST
    }
}

fn paired<H: Household>(protections: Protections) -> (Simulation<H>, DeviceId) {
    let mut simulation = Simulation::new(SEED, protections);
    let device = simulation.pair_deliberately().unwrap();
    (simulation, device)
}

fn in_session<H: Household>(protections: Protections) -> (Simulation<H>, DeviceId) {
    let (mut simulation, device) = paired::<H>(protections);
    simulation.use_undisturbed(device, H::USUAL).unwrap();
    assert!(!simulation.purpose().shows_wanted());
    (simulation, device)
}

fn answered(arrival: Result<Arrival, Refusal>) -> usize {
    match arrival.unwrap() {
        Arrival::Answered(index) => index,
        Arrival::Confirmed => panic!("expected an answer"),
    }
}

fn listen<H: Household>(protections: Protections) -> bool {
    let (mut simulation, device) = in_session::<H>(protections);
    let index = simulation.transmit(device, H::WANTED).unwrap();
    simulation.eavesdrop(index).is_some_and(H::is_wanted)
}

fn forge<H: Household>(protections: Protections) -> (bool, Option<Refusal>) {
    let (mut simulation, device) = in_session::<H>(protections);
    let refusal = simulation.forge(device, H::WANTED).err();
    (simulation.purpose().shows_wanted(), refusal)
}

fn replay<H: Household>(protections: Protections) -> (bool, Option<Refusal>) {
    let (mut simulation, device) = in_session::<H>(protections);
    let wanted = simulation.transmit(device, H::WANTED).unwrap();
    simulation.deliver_all(wanted).unwrap();
    simulation.use_undisturbed(device, H::USUAL).unwrap();
    let refusal = simulation.deliver(wanted).err();
    (simulation.purpose().shows_wanted(), refusal)
}

fn change<H: Household>(protections: Protections) -> (bool, Option<Refusal>) {
    let (mut simulation, device) = in_session::<H>(protections);
    let usual = simulation.transmit(device, H::USUAL).unwrap();
    let changed = simulation.change(usual, H::FLIPS).unwrap();
    let refusal = simulation.deliver(changed).err();
    (simulation.purpose().shows_wanted(), refusal)
}

fn delay<H: Household>(protections: Protections) -> (bool, Option<Refusal>) {
    let (mut simulation, device) = in_session::<H>(protections);
    let held_back = simulation.transmit(device, H::WANTED).unwrap();
    simulation.advance(5 * 60_000);
    let refusal = simulation.deliver(held_back).err();
    (simulation.purpose().shows_wanted(), refusal)
}

fn drop_one<H: Household>(protections: Protections) -> bool {
    let (mut simulation, device) = in_session::<H>(protections);
    simulation.transmit(device, H::WANTED).unwrap();
    (0..5).all(|_| {
        simulation.advance(3_000);
        simulation.use_undisturbed(device, H::WANTED).is_err()
    })
}

fn pair_secretly<H: Household>(protections: Protections) -> (bool, Option<Refusal>) {
    let (mut simulation, _) = in_session::<H>(protections);
    simulation.advance(PAIRING_WINDOW_MS + 1);
    let refusal = simulation.pair_secretly(H::WANTED).err();
    (simulation.purpose().shows_wanted(), refusal)
}

fn steal_keys_later<H: Household>(protections: Protections) -> bool {
    let (mut simulation, device) = in_session::<H>(protections);
    let recorded = simulation.transmit(device, H::WANTED).unwrap();
    simulation.deliver_all(recorded).unwrap();
    assert!(simulation.eavesdrop(recorded).is_none());
    simulation.advance(SESSION_MS);
    simulation.steal_keys(device).unwrap();
    simulation.eavesdrop(recorded).is_some_and(H::is_wanted)
}

macro_rules! for_both_households {
    ($($name:ident => $check:ident;)*) => {
        mod garage { use super::*; $(#[test] fn $name() { $check::<Garage>(); })* }
        mod climate { use super::*; $(#[test] fn $name() { $check::<Climate>(); })* }
    };
}

for_both_households! {
    listening => check_listening;
    forging => check_forging;
    replaying => check_replaying;
    changing => check_changing;
    delaying => check_delaying;
    dropping => check_dropping;
    pairing_secretly => check_pairing_secretly;
    stealing_keys_later => check_stealing_keys_later;
}

fn off(protection: Protection) -> Protections {
    Protections::all().without(protection)
}

fn check_listening<H: Household>() {
    assert!(listen::<H>(off(Protection::Secrecy)));
    assert!(!listen::<H>(Protections::all()));
}

fn check_forging<H: Household>() {
    assert_eq!(forge::<H>(off(Protection::Authentication)), (true, None));
    let refused = (false, Some(Refusal::NotGenuine));
    assert_eq!(forge::<H>(Protections::all()), refused);
}

fn check_replaying<H: Household>() {
    assert_eq!(replay::<H>(off(Protection::ReplayMemory)), (true, None));
    let refused = (false, Some(Refusal::Replayed));
    assert_eq!(replay::<H>(Protections::all()), refused);
}

fn check_changing<H: Household>() {
    assert_eq!(change::<H>(off(Protection::Integrity)), (true, None));
    let refused = (false, Some(Refusal::NotGenuine));
    assert_eq!(change::<H>(Protections::all()), refused);
}

fn check_delaying<H: Household>() {
    assert_eq!(delay::<H>(off(Protection::Freshness)), (true, None));
    let refused = (false, Some(Refusal::TooLate));
    assert_eq!(delay::<H>(Protections::all()), refused);
}

fn check_dropping<H: Household>() {
    assert!(drop_one::<H>(off(Protection::LossTolerance)));
    assert!(!drop_one::<H>(Protections::all()));
}

fn check_pairing_secretly<H: Household>() {
    let succeeded = pair_secretly::<H>(off(Protection::PairingConsent));
    assert_eq!(succeeded, (true, None));
    let refused = (false, Some(Refusal::PairingClosed));
    assert_eq!(pair_secretly::<H>(Protections::all()), refused);
}

fn check_stealing_keys_later<H: Household>() {
    assert!(steal_keys_later::<H>(off(Protection::FreshExchange)));
    assert!(!steal_keys_later::<H>(Protections::all()));
}

#[test]
fn keys_stolen_during_a_session_open_that_session() {
    let (mut simulation, device) = in_session::<Garage>(Protections::all());
    let index = simulation.transmit(device, DoorCommand::Open).unwrap();
    simulation.steal_keys(device).unwrap();
    assert_eq!(simulation.eavesdrop(index), Some(DoorCommand::Open));
}

#[test]
fn a_recording_stays_closed_while_one_half_of_the_exchange_holds() {
    let (mut simulation, device) = in_session::<Garage>(Protections::all());
    let index = simulation.transmit(device, DoorCommand::Open).unwrap();
    simulation.advance(SESSION_MS);
    simulation.steal_keys(device).unwrap();
    let read = |broken| simulation.eavesdrop_with_broken_half(index, broken);
    assert_eq!(read(ExchangeHalf::Curve), None);
    assert_eq!(read(ExchangeHalf::Lattice), None);
    assert_eq!(read(ExchangeHalf::Both), Some(DoorCommand::Open));
}

#[test]
fn both_halves_broken_still_need_the_pairing_key() {
    let (mut simulation, device) = in_session::<Garage>(Protections::all());
    let index = simulation.transmit(device, DoorCommand::Open).unwrap();
    let read = simulation.eavesdrop_with_broken_half(index, ExchangeHalf::Both);
    assert_eq!(read, None);
}

#[test]
fn a_welcome_held_back_does_not_open_the_door_later() {
    for (protections, opens) in [
        (Protections::all(), false),
        (off(Protection::Freshness), true),
    ] {
        let (mut simulation, device) = paired::<Garage>(protections);
        let hello = simulation.transmit(device, DoorCommand::Open).unwrap();
        let welcome = answered(simulation.deliver(hello));
        simulation.advance(5 * 60_000);
        assert_eq!(simulation.deliver_all(welcome).is_ok(), opens);
        assert_eq!(simulation.purpose().shows_wanted(), opens);
    }
}

#[test]
fn a_hello_held_back_does_not_open_the_door_later() {
    let (mut simulation, device) = paired::<Garage>(Protections::all());
    let hello = simulation.transmit(device, DoorCommand::Open).unwrap();
    simulation.advance(60_000);
    assert_eq!(simulation.deliver_all(hello), Err(Refusal::TooLate));
    assert!(!simulation.purpose().shows_wanted());
}

#[test]
fn a_message_is_fresh_until_the_limit_whatever_the_clocks_show() {
    for seed in 0..20 {
        let mut simulation = Simulation::<Garage>::new([seed; 32], Protections::all());
        let device = simulation.pair_deliberately().unwrap();
        simulation
            .use_undisturbed(device, DoorCommand::Close)
            .unwrap();
        let in_time = simulation.transmit(device, DoorCommand::Open).unwrap();
        simulation.advance(FRESH_FOR_MS);
        simulation.deliver(in_time).unwrap();
        simulation
            .use_undisturbed(device, DoorCommand::Open)
            .unwrap();
        let late = simulation.transmit(device, DoorCommand::Close).unwrap();
        simulation.advance(FRESH_FOR_MS + 1);
        assert_eq!(simulation.deliver(late), Err(Refusal::TooLate));
    }
}

#[test]
fn losing_any_message_costs_at_most_that_one_use() {
    for lost in [
        MessageKind::Hello,
        MessageKind::Welcome,
        MessageKind::Payload,
        MessageKind::Receipt,
    ] {
        let (mut simulation, device) = paired::<Garage>(Protections::all());
        let mut index = simulation.transmit(device, DoorCommand::Close).unwrap();
        while simulation.air()[index].message.kind() != lost {
            index = answered(simulation.deliver(index));
        }
        simulation.advance(1_001);
        simulation
            .use_undisturbed(device, DoorCommand::Open)
            .unwrap();
        assert!(simulation.purpose().shows_wanted(), "after losing {lost:?}");
    }
}

#[test]
fn thousands_of_lost_messages_lock_nobody_out() {
    let (mut simulation, device) = in_session::<Garage>(Protections::all());
    for _ in 0..3_000 {
        simulation.transmit(device, DoorCommand::Open).unwrap();
    }
    simulation
        .use_undisturbed(device, DoorCommand::Open)
        .unwrap();
}

#[test]
fn an_old_hello_played_again_neither_ends_a_session_nor_locks_out() {
    let (mut simulation, device) = in_session::<Garage>(Protections::all());
    let old_hello = 0;
    simulation.deliver(old_hello).unwrap();
    simulation
        .use_undisturbed(device, DoorCommand::Open)
        .unwrap();

    simulation.advance(SESSION_MS);
    let hello = simulation.transmit(device, DoorCommand::Close).unwrap();
    let welcome = answered(simulation.deliver(hello));
    let command = answered(simulation.deliver(welcome));
    simulation.deliver(old_hello).unwrap();
    assert_eq!(simulation.deliver(command), Err(Refusal::NoSession));
    simulation.advance(1_001);
    simulation
        .use_undisturbed(device, DoorCommand::Close)
        .unwrap();
    assert!(!simulation.purpose().shows_wanted());
}

#[test]
fn every_recorded_message_is_useless_after_its_session() {
    let (mut simulation, device) = in_session::<Garage>(Protections::all());
    simulation
        .use_undisturbed(device, DoorCommand::Open)
        .unwrap();
    simulation
        .use_undisturbed(device, DoorCommand::Close)
        .unwrap();
    simulation.advance(SESSION_MS);
    for index in 0..simulation.air().len() {
        let _ = simulation.deliver_all(index);
        assert!(!simulation.purpose().shows_wanted());
    }
}

#[test]
fn flipping_any_bit_of_any_message_gets_it_refused() {
    use v10r_device_link::{Door, Reaction, Remote};
    let mut rng = <chacha20::ChaCha20Rng as rand_core::SeedableRng>::from_seed(SEED);
    let mut door = Door::new();
    door.press_pairing_button(0);
    let mut remote = Remote::new(door.pair(0, &mut rng).unwrap());

    let hello = remote.transmit(0, DoorCommand::Open, &mut rng);
    for changed in every_bit_flipped(&hello) {
        assert!(changed.and_then(|m| door.receive(0, &m, &mut rng)).is_err());
    }
    let welcome = door.receive(0, &hello, &mut rng).unwrap();
    for changed in every_bit_flipped(&welcome) {
        assert!(changed.and_then(|m| remote.receive(0, &m)).is_err());
    }
    let Reaction::Send(command) = remote.receive(0, &welcome).unwrap() else {
        panic!("a welcome is answered with the command");
    };
    for changed in every_bit_flipped(&command) {
        assert!(changed.and_then(|m| door.receive(0, &m, &mut rng)).is_err());
    }
    let receipt = door.receive(0, &command, &mut rng).unwrap();
    for changed in every_bit_flipped(&receipt) {
        assert!(changed.and_then(|m| remote.receive(0, &m)).is_err());
    }
    assert!(matches!(
        remote.receive(0, &receipt),
        Ok(Reaction::Confirmed)
    ));
}

fn every_bit_flipped(
    message: &Message,
) -> impl Iterator<Item = Result<Message, Refusal>> + use<'_> {
    (0..message.as_bytes().len() * 8).map(|bit| {
        let mut bytes = message.as_bytes().to_vec();
        bytes[bit / 8] ^= 1 << (bit % 8);
        Message::from_bytes(&bytes)
    })
}
