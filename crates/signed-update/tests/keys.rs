mod support;

use getrandom::{rand_core::UnwrapErr, SysRng};
use support::*;
use v10r_signed_update::{
    KeyChange, MakerKeys, PublicKey, Refusal, SignatureAlgorithm, SigningKey, TrustStore,
};

#[test]
fn a_device_in_use_accepts_a_new_release_key_and_drops_the_old_one() {
    let maker = Maker::new();
    let mut door = maker.door();
    let installed = door.check_release(&release(3, &maker.release)).unwrap();
    door.record_installed(&installed).unwrap();

    let new_key = test_only_key();
    door.accept_key_change(&key_change(
        1,
        maker_keys(&new_key, &maker.root),
        &maker.root,
    ))
    .unwrap();

    assert!(door.check_release(&release(4, &new_key)).is_ok());
    assert_eq!(
        door.check_release(&release(4, &maker.release)).unwrap_err(),
        Refusal::UnknownKey(maker.release.public().id().clone())
    );
    assert_eq!(door.installed_version(), 3);
}

#[test]
fn a_device_that_missed_two_key_changes_catches_up_in_order() {
    let maker = Maker::new();
    let mut door = maker.door();
    let (second_root, second, third) = (test_only_key(), test_only_key(), test_only_key());
    let first_change = key_change(1, maker_keys(&second, &second_root), &maker.root);
    let second_change = key_change(2, maker_keys(&third, &second_root), &second_root);

    assert_eq!(
        door.accept_key_change(&second_change).unwrap_err(),
        Refusal::UnknownKey(second_root.public().id().clone())
    );
    door.accept_key_change(&first_change).unwrap();
    door.accept_key_change(&second_change).unwrap();
    assert!(door.check_release(&release(1, &third)).is_ok());
}

#[test]
fn an_old_key_change_cannot_bring_a_withdrawn_key_back() {
    let maker = Maker::new();
    let mut door = maker.door();
    let withdrawn = test_only_key();
    let current = test_only_key();
    let first_change = key_change(1, maker_keys(&withdrawn, &maker.root), &maker.root);
    door.accept_key_change(&first_change).unwrap();
    door.accept_key_change(&key_change(
        2,
        maker_keys(&current, &maker.root),
        &maker.root,
    ))
    .unwrap();
    assert_eq!(
        door.accept_key_change(&first_change).unwrap_err(),
        Refusal::KeyChangeOutOfOrder {
            expected: 3,
            found: 1
        }
    );
    assert!(door.check_release(&release(1, &withdrawn)).is_err());
}

#[test]
fn a_stolen_release_key_cannot_change_the_keys() {
    let maker = Maker::new();
    let mut door = maker.door();
    let thief = test_only_key();
    assert_eq!(
        door.accept_key_change(&key_change(
            1,
            maker_keys(&thief, &maker.root),
            &maker.release
        ))
        .unwrap_err(),
        Refusal::UnknownKey(maker.release.public().id().clone())
    );
}

#[test]
fn a_root_key_cannot_sign_a_release() {
    let maker = Maker::new();
    assert_eq!(
        maker
            .door()
            .check_release(&release(1, &maker.root))
            .unwrap_err(),
        Refusal::UnknownKey(maker.root.public().id().clone())
    );
}

#[test]
fn a_signature_for_a_release_is_no_signature_for_a_key_change() {
    let maker = Maker::new();
    let mut door = maker.door();
    let mut mixed = key_change(1, maker.keys(), &maker.root);
    mixed.signatures = release(1, &maker.root).signatures;
    assert!(door.accept_key_change(&mixed).is_err());

    let signed_as_release = release(1, &maker.root);
    assert_eq!(
        door.accept_key_change(&signed_as_release).unwrap_err(),
        Refusal::WrongSignature(SignatureAlgorithm::MlDsa65)
    );
}

#[test]
fn a_key_change_for_another_product_is_refused() {
    let maker = Maker::new();
    let change = KeyChange::new("garden-gate", 1, maker.keys()).sign(&maker.root);
    assert!(matches!(
        maker.door().accept_key_change(&change).unwrap_err(),
        Refusal::OtherProduct { .. }
    ));
}

#[test]
fn a_list_that_would_end_all_updates_is_refused() {
    let maker = Maker::new();
    let (release, root) = (public(&maker.release), public(&maker.root));
    for (releases, roots) in [
        (vec![], vec![root.clone()]),
        (vec![release], vec![]),
        (vec![root.clone()], vec![root]),
    ] {
        assert!(matches!(
            MakerKeys::new(releases, roots),
            Err(Refusal::UnusableKeyList(_))
        ));
    }
}

#[test]
fn a_signed_key_change_without_keys_leaves_the_device_as_it_was() {
    let maker = Maker::new();
    let mut door = maker.door();
    let before = door.to_json();
    let no_keys: MakerKeys = serde_json::from_str(r#"{"release": [], "root": []}"#).unwrap();
    assert!(matches!(
        door.accept_key_change(&key_change(1, no_keys, &maker.root)),
        Err(Refusal::UnusableKeyList(_))
    ));
    assert_eq!(door.to_json(), before);
}

#[test]
fn an_owner_key_signs_releases_and_survives_a_change_of_maker_keys() {
    let maker = Maker::new();
    let mut door = maker.door();
    let owner = test_only_key();
    assert!(door.check_release(&release(1, &owner)).is_err());

    door.trust_owner_key(public(&owner)).unwrap();
    assert!(door.check_release(&release(1, &owner)).is_ok());
    assert!(door.check_release(&release(1, &maker.release)).is_ok());

    let next = Maker::new();
    door.accept_key_change(&key_change(1, next.keys(), &maker.root))
        .unwrap();
    assert!(door.check_release(&release(1, &owner)).is_ok());

    door.forget_owner_key(owner.public().id());
    assert!(door.check_release(&release(1, &owner)).is_err());
}

#[test]
fn an_owner_key_cannot_replace_the_makers_keys() {
    let maker = Maker::new();
    let mut door = maker.door();
    let owner = test_only_key();
    door.trust_owner_key(public(&owner)).unwrap();
    assert!(door
        .accept_key_change(&key_change(1, maker.keys(), &owner))
        .is_err());
}

#[test]
fn a_real_device_refuses_test_keys_everywhere() {
    let mut random = UnwrapErr(SysRng);
    let (release_key, root) = (
        SigningKey::generate(&mut random),
        SigningKey::generate(&mut random),
    );
    let test_key = test_only_key();
    let refused = Refusal::TestKey(test_key.public().id().clone());

    assert_eq!(
        TrustStore::new(PRODUCT, maker_keys(&test_key, &root)).unwrap_err(),
        refused
    );
    let mut door = TrustStore::new(PRODUCT, maker_keys(&release_key, &root)).unwrap();
    let before = door.to_json();
    assert_eq!(
        door.trust_owner_key(public(&test_key)).unwrap_err(),
        refused
    );
    assert_eq!(
        door.accept_key_change(&key_change(1, maker_keys(&test_key, &root), &root))
            .unwrap_err(),
        refused
    );
    assert_eq!(door.to_json(), before);
}

#[test]
fn the_test_mark_cannot_be_removed_from_a_key() {
    let mut json = public(&test_only_key()).to_json();
    edit_json(&mut json, |key| key["testOnly"] = false.into());
    assert_eq!(
        PublicKey::from_json(&json).unwrap_err(),
        Refusal::Unreadable("public key")
    );
}

#[test]
fn a_signing_key_survives_saving_and_is_never_printed() {
    let key = test_only_key();
    let secret = key.to_secret_json();
    let again = SigningKey::from_secret_json(&secret).unwrap();
    assert_eq!(again.public(), key.public());

    let printed = format!("{key:?}");
    let record: serde_json::Value = serde_json::from_slice(&secret).unwrap();
    for field in ["mlDsa65Seed", "ecdsaP384Scalar"] {
        assert!(!printed.contains(record[field].as_str().unwrap()));
    }
    assert_eq!(
        printed,
        format!("SigningKey({}, secret not shown)", key.public().id())
    );
}
