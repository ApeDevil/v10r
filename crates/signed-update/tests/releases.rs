mod support;

use serde_json::Value;
use support::*;
use v10r_signed_update::{ListedFile, Refusal, ReleaseManifest, SignatureAlgorithm, TrustStore};

#[test]
fn a_genuine_release_is_accepted_and_its_version_remembered() {
    let maker = Maker::new();
    let mut door = maker.door();
    let checked = door.check_release(&release(2, &maker.release)).unwrap();
    assert_eq!(door.installed_version(), 0);
    door.record_installed(&checked).unwrap();
    assert_eq!(door.installed_version(), 2);
    let after_a_restart = TrustStore::from_json(&door.to_json()).unwrap();
    assert_eq!(after_a_restart.installed_version(), 2);
}

#[test]
fn a_changed_file_is_refused() {
    let manifest = manifest(PRODUCT, 1);
    let firmware = &manifest.files()[0];
    let result = |content: &[u8]| {
        let mut check = firmware.start_check();
        content.chunks(7).try_for_each(|part| check.update(part))?;
        check.finish()
    };
    let refused = Err(Refusal::ChangedFile("firmware.bin".into()));
    assert_eq!(result(FIRMWARE), Ok(()));
    for position in 0..FIRMWARE.len() {
        let mut changed = FIRMWARE.to_vec();
        changed[position] ^= 1;
        assert_eq!(result(&changed), refused);
    }
    assert_eq!(result(&FIRMWARE[1..]), refused);
    assert_eq!(result(&[FIRMWARE, b"!"].concat()), refused);
}

#[test]
fn a_changed_manifest_is_refused() {
    let maker = Maker::new();
    let mut changed = release(1, &maker.release);
    edit_json(&mut changed.document, |manifest| {
        manifest["version"] = 9.into()
    });
    assert_eq!(
        maker.door().check_release(&changed).unwrap_err(),
        Refusal::WrongSignature(SignatureAlgorithm::MlDsa65)
    );
}

#[test]
fn each_missing_signature_is_refused() {
    let maker = Maker::new();
    for (field, algorithm) in [
        ("mlDsa65", SignatureAlgorithm::MlDsa65),
        ("ecdsaP384", SignatureAlgorithm::EcdsaP384),
    ] {
        for missing in [None, Some(Value::Null)] {
            let mut half = release(1, &maker.release);
            edit_json(&mut half.signatures, |signatures| match missing {
                None => drop(signatures.as_object_mut().unwrap().remove(field)),
                Some(null) => signatures[field] = null,
            });
            assert_eq!(
                maker.door().check_release(&half).unwrap_err(),
                Refusal::MissingSignature(algorithm)
            );
        }
    }
}

#[test]
fn one_good_signature_does_not_make_up_for_a_wrong_one() {
    let maker = Maker::new();
    for (field, algorithm) in [
        ("mlDsa65", SignatureAlgorithm::MlDsa65),
        ("ecdsaP384", SignatureAlgorithm::EcdsaP384),
    ] {
        let other: Value = serde_json::from_slice(&release(2, &maker.release).signatures).unwrap();
        for wrong in [other[field].clone(), "".into(), "not Base64!".into()] {
            let mut half = release(1, &maker.release);
            edit_json(&mut half.signatures, |signatures| signatures[field] = wrong);
            assert_eq!(
                maker.door().check_release(&half).unwrap_err(),
                Refusal::WrongSignature(algorithm)
            );
        }
    }
}

#[test]
fn an_unknown_key_is_refused() {
    let maker = Maker::new();
    let stranger = test_only_key();
    assert_eq!(
        maker
            .door()
            .check_release(&release(1, &stranger))
            .unwrap_err(),
        Refusal::UnknownKey(stranger.public().id().clone())
    );
}

#[test]
fn a_stranger_who_writes_the_makers_key_id_is_refused() {
    let maker = Maker::new();
    let mut forged = release(1, &test_only_key());
    edit_json(&mut forged.signatures, |signatures| {
        signatures["keyId"] = maker.release.public().id().as_str().into();
    });
    assert_eq!(
        maker.door().check_release(&forged).unwrap_err(),
        Refusal::WrongSignature(SignatureAlgorithm::MlDsa65)
    );
}

#[test]
fn a_manifest_for_another_product_is_refused() {
    let maker = Maker::new();
    assert_eq!(
        maker
            .door()
            .check_release(&manifest("garden-gate", 1).sign(&maker.release))
            .unwrap_err(),
        Refusal::OtherProduct {
            expected: PRODUCT.into(),
            found: "garden-gate".into()
        }
    );
}

#[test]
fn an_older_version_is_refused_and_the_installed_one_can_be_repaired() {
    let maker = Maker::new();
    let mut door = maker.door();
    let checked = door.check_release(&release(5, &maker.release)).unwrap();
    door.record_installed(&checked).unwrap();
    assert_eq!(
        door.check_release(&release(4, &maker.release)).unwrap_err(),
        Refusal::OlderVersion {
            installed: 5,
            offered: 4
        }
    );
    assert!(door.check_release(&release(5, &maker.release)).is_ok());
}

#[test]
fn recording_a_release_checked_earlier_never_lowers_the_version() {
    let maker = Maker::new();
    let mut door = maker.door();
    let earlier = door.check_release(&release(1, &maker.release)).unwrap();
    let later = door.check_release(&release(2, &maker.release)).unwrap();
    door.record_installed(&later).unwrap();
    door.record_installed(&earlier).unwrap();
    assert_eq!(door.installed_version(), 2);
}

#[test]
fn paths_that_leave_the_release_are_refused() {
    for path in [
        "../door",
        "a/../../door",
        "/etc/door",
        "a//b",
        "./a",
        "a/",
        "",
        "C:door",
        "a\\b",
        "a\nb",
    ] {
        let files = vec![ListedFile::from_content(path, b"")];
        assert_eq!(
            ReleaseManifest::new(PRODUCT, 1, files).unwrap_err(),
            Refusal::UnsafePath(path.into())
        );
    }
}

#[test]
fn two_entries_for_one_file_are_refused() {
    let files = vec![
        ListedFile::from_content("firmware.bin", b"good"),
        ListedFile::from_content("Firmware.bin", b"bad"),
    ];
    assert_eq!(
        ReleaseManifest::new(PRODUCT, 1, files).unwrap_err(),
        Refusal::ListedTwice("Firmware.bin".into())
    );
}

#[test]
fn a_release_signed_before_a_library_update_still_verifies() {
    let door = TrustStore::from_json(include_bytes!("fixtures/test-only-trust.json")).unwrap();
    let signed = v10r_signed_update::SignedDocument {
        document: include_bytes!("fixtures/release/manifest.json").to_vec(),
        signatures: include_bytes!("fixtures/release/manifest.signatures.json").to_vec(),
    };
    assert_eq!(door.check_release(&signed).unwrap().manifest().version(), 7);
}
