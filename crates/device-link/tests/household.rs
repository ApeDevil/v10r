use v10r_device_link::simulation::Simulation;
use v10r_device_link::{
    Climate, DoorCommand, DoorPosition, Garage, Message, Pairing, Protections, Refusal,
    Temperature, MAX_PAIRED, PAIRING_WINDOW_MS,
};

fn garage() -> Simulation<Garage> {
    Simulation::new([3; 32], Protections::all())
}

#[test]
fn a_paired_remote_opens_and_closes_the_door() {
    let mut garage = garage();
    let remote = garage.pair_deliberately().unwrap();
    garage.use_undisturbed(remote, DoorCommand::Open).unwrap();
    assert_eq!(garage.purpose().position(), DoorPosition::Open);
    garage.use_undisturbed(remote, DoorCommand::Close).unwrap();
    assert_eq!(garage.purpose().position(), DoorPosition::Closed);
}

#[test]
fn a_running_session_needs_no_new_exchange() {
    let mut garage = garage();
    let remote = garage.pair_deliberately().unwrap();
    garage.use_undisturbed(remote, DoorCommand::Open).unwrap();
    assert_eq!(garage.air().len(), 4);
    garage.use_undisturbed(remote, DoorCommand::Close).unwrap();
    assert_eq!(garage.air().len(), 6);
}

#[test]
fn a_sensor_reports_to_its_hub() {
    let mut home = Simulation::<Climate>::new([3; 32], Protections::all());
    let sensor = home.pair_deliberately().unwrap();
    for hundredths_of_celsius in [2_150, -1_250, 0] {
        let reading = Temperature {
            hundredths_of_celsius,
        };
        home.use_undisturbed(sensor, reading).unwrap();
        assert_eq!(home.purpose().latest(), Some((sensor, reading)));
    }
}

#[test]
fn each_remote_is_removed_alone() {
    let mut garage = garage();
    let kept = garage.pair_deliberately().unwrap();
    let lost = garage.pair_deliberately().unwrap();
    garage.use_undisturbed(kept, DoorCommand::Close).unwrap();
    garage.use_undisturbed(lost, DoorCommand::Close).unwrap();
    assert!(garage.remove(lost));
    assert!(!garage.remove(lost));
    let refused = garage.use_undisturbed(lost, DoorCommand::Open);
    assert_eq!(refused, Err(Refusal::NotPaired));
    assert_eq!(garage.paired_devices(), [kept]);
    garage.use_undisturbed(kept, DoorCommand::Open).unwrap();
    assert_eq!(garage.purpose().position(), DoorPosition::Open);
}

#[test]
fn the_key_of_one_remote_opens_nothing_sent_by_another() {
    let mut garage = garage();
    let stolen = garage.pair_deliberately().unwrap();
    let other = garage.pair_deliberately().unwrap();
    garage.use_undisturbed(stolen, DoorCommand::Close).unwrap();
    garage.use_undisturbed(other, DoorCommand::Close).unwrap();
    let message = garage.transmit(other, DoorCommand::Open).unwrap();
    garage.steal_keys(stolen).unwrap();
    assert_eq!(garage.eavesdrop(message), None);
}

#[test]
fn one_press_of_the_button_pairs_one_device_within_its_window() {
    let mut garage = garage();
    assert_eq!(garage.pair(), Err(Refusal::PairingClosed));
    garage.press_pairing_button();
    garage.advance(PAIRING_WINDOW_MS);
    garage.pair().unwrap();
    assert_eq!(garage.pair(), Err(Refusal::PairingClosed));
    garage.press_pairing_button();
    garage.advance(PAIRING_WINDOW_MS + 1);
    assert_eq!(garage.pair(), Err(Refusal::PairingClosed));
}

#[test]
fn a_full_base_refuses_one_more_until_a_device_is_removed() {
    let mut garage = garage();
    let first = garage.pair_deliberately().unwrap();
    for _ in 1..MAX_PAIRED {
        garage.pair_deliberately().unwrap();
    }
    assert_eq!(garage.pair_deliberately(), Err(Refusal::NoRoom));
    garage.remove(first);
    garage.pair_deliberately().unwrap();
}

#[test]
fn bytes_that_are_no_message_are_refused() {
    assert_eq!(Message::from_bytes(&[]), Err(Refusal::Malformed));
    assert_eq!(Message::from_bytes(&[1, 3, 0]), Err(Refusal::Malformed));
    assert_eq!(Message::from_bytes(&[1, 9]), Err(Refusal::Malformed));
    let other_version = Message::from_bytes(&[2, 3, 0]);
    assert_eq!(other_version, Err(Refusal::UnknownVersion));
}

#[test]
fn debug_output_never_shows_a_key() {
    let mut door = v10r_device_link::Door::new();
    door.press_pairing_button(0);
    let mut rng = <chacha20::ChaCha20Rng as rand_core::SeedableRng>::from_seed([3; 32]);
    let pairing: Pairing = door.pair(0, &mut rng).unwrap();
    let shown = format!("{pairing:?}");
    let device = format!("Pairing of {:?}", pairing.device());
    assert_eq!(shown, device);
}
