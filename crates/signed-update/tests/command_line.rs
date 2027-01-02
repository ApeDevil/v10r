use std::fs;
use std::path::Path;
use std::process::{Command, Output};

use tempfile::TempDir;

fn run(folder: &Path, line: &str) -> Output {
    Command::new(env!("CARGO_BIN_EXE_signed-update"))
        .args(line.split_whitespace())
        .current_dir(folder)
        .output()
        .unwrap()
}

fn succeed(folder: &Path, line: &str) -> String {
    let output = run(folder, line);
    let text = String::from_utf8([output.stdout, output.stderr].concat()).unwrap();
    assert!(output.status.success(), "{line}: {text}");
    text
}

fn refuse(folder: &Path, line: &str) -> String {
    let output = run(folder, line);
    assert_eq!(output.status.code(), Some(1), "{line}");
    let text = String::from_utf8(output.stderr).unwrap();
    assert!(text.starts_with("REFUSED: "), "{line}: {text}");
    text
}

#[test]
fn the_walkthrough_in_the_guide_works() {
    let folder = TempDir::new().unwrap();
    let at = folder.path();
    for name in ["release-1", "release-2"] {
        fs::create_dir(at.join(name)).unwrap();
        fs::write(at.join(name).join("firmware.bin"), name).unwrap();
    }
    for name in ["everyday", "next", "root", "owner"] {
        succeed(at, &format!("new-key {name}"));
    }

    succeed(at, "trust door.json --product garage-door --release-key everyday.public-key.json --root-key root.public-key.json");
    succeed(
        at,
        "sign release-1 --product garage-door --version 1 --key everyday.signing-key.json",
    );
    succeed(at, "check release-1 --trust door.json");
    succeed(at, "record-installed release-1 --trust door.json");

    succeed(at, "change-keys change-1.json --product garage-door --number 1 --release-key next.public-key.json --root-key root.public-key.json --key root.signing-key.json");
    succeed(
        at,
        "sign release-2 --product garage-door --version 2 --key next.signing-key.json",
    );
    assert!(refuse(at, "check release-2 --trust door.json").contains("not trusted"));
    succeed(at, "accept-key-change change-1.json --trust door.json");
    succeed(at, "record-installed release-2 --trust door.json");

    succeed(
        at,
        "sign release-1 --product garage-door --version 3 --key owner.signing-key.json",
    );
    refuse(at, "check release-1 --trust door.json");
    succeed(
        at,
        "trust-owner-key owner.public-key.json --trust door.json",
    );
    succeed(at, "check release-1 --trust door.json");

    fs::write(at.join("release-2/firmware.bin"), "release-X").unwrap();
    assert!(refuse(at, "check release-2 --trust door.json").contains("was changed"));
}

#[test]
fn a_new_private_key_stays_private() {
    let folder = TempDir::new().unwrap();
    let printed = succeed(folder.path(), "new-key everyday");
    let path = folder.path().join("everyday.signing-key.json");
    let secret: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    for field in ["mlDsa65Seed", "ecdsaP384Scalar"] {
        assert!(!printed.contains(secret[field].as_str().unwrap()));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = fs::metadata(&path).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }
    assert_eq!(
        run(folder.path(), "new-key everyday").status.code(),
        Some(1)
    );
    let unchanged: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    assert_eq!(unchanged, secret);
}

#[test]
fn a_private_key_is_not_created_inside_a_repository() {
    let folder = TempDir::new().unwrap();
    fs::create_dir_all(folder.path().join(".git")).unwrap();
    fs::create_dir_all(folder.path().join("keys")).unwrap();
    let output = run(folder.path(), "new-key keys/everyday");
    assert_eq!(output.status.code(), Some(1));
    assert_eq!(fs::read_dir(folder.path().join("keys")).unwrap().count(), 0);
}

#[test]
fn wrong_use_is_told_apart_from_a_refusal() {
    let folder = TempDir::new().unwrap();
    for line in ["", "launch x", "check release-1", "sign x --version one"] {
        assert_eq!(run(folder.path(), line).status.code(), Some(2), "{line}");
    }
}
