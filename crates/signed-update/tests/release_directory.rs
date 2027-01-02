mod support;

use std::fs;

use support::*;
use tempfile::TempDir;
use v10r_signed_update::release_directory::{check_directory, sign_directory, DirectoryProblem};
use v10r_signed_update::Refusal;

fn signed_folder(maker: &Maker) -> TempDir {
    let folder = TempDir::new().unwrap();
    fs::create_dir(folder.path().join("sounds")).unwrap();
    fs::write(folder.path().join("firmware.bin"), FIRMWARE).unwrap();
    fs::write(folder.path().join("sounds/beep.raw"), b"beep").unwrap();
    sign_directory(folder.path(), PRODUCT, 1, &maker.release).unwrap();
    folder
}

fn refusal(maker: &Maker, folder: &TempDir) -> Refusal {
    match check_directory(folder.path(), &maker.door()).unwrap_err() {
        DirectoryProblem::Refused(refusal) => refusal,
        other => panic!("{other}"),
    }
}

#[test]
fn a_genuine_folder_is_accepted() {
    let maker = Maker::new();
    let folder = signed_folder(&maker);
    let release = check_directory(folder.path(), &maker.door()).unwrap();
    assert_eq!(release.manifest().files().len(), 2);
}

#[test]
fn a_changed_a_missing_and_an_added_file_are_refused() {
    let maker = Maker::new();

    let folder = signed_folder(&maker);
    fs::write(folder.path().join("sounds/beep.raw"), b"boop").unwrap();
    assert_eq!(
        refusal(&maker, &folder),
        Refusal::ChangedFile("sounds/beep.raw".into())
    );

    let folder = signed_folder(&maker);
    fs::remove_file(folder.path().join("sounds/beep.raw")).unwrap();
    assert_eq!(
        refusal(&maker, &folder),
        Refusal::MissingFile("sounds/beep.raw".into())
    );

    let folder = signed_folder(&maker);
    fs::write(folder.path().join("sounds/extra.sh"), b"").unwrap();
    assert_eq!(
        refusal(&maker, &folder),
        Refusal::UnlistedFile("sounds/extra.sh".into())
    );
}

#[test]
fn a_private_key_is_not_released() {
    let folder = TempDir::new().unwrap();
    fs::write(folder.path().join("maker.signing-key.json"), b"{}").unwrap();
    assert!(matches!(
        sign_directory(folder.path(), PRODUCT, 1, &test_only_key()),
        Err(DirectoryProblem::SigningKeyInRelease(_))
    ));
}

#[cfg(unix)]
#[test]
fn a_symbolic_link_is_refused() {
    let maker = Maker::new();
    let folder = signed_folder(&maker);
    let elsewhere = TempDir::new().unwrap();
    fs::write(elsewhere.path().join("firmware.bin"), FIRMWARE).unwrap();
    fs::remove_file(folder.path().join("firmware.bin")).unwrap();
    std::os::unix::fs::symlink(
        elsewhere.path().join("firmware.bin"),
        folder.path().join("firmware.bin"),
    )
    .unwrap();
    assert!(matches!(
        check_directory(folder.path(), &maker.door()),
        Err(DirectoryProblem::NotAPlainFile(_))
    ));
}
