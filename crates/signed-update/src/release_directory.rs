use alloc::string::{String, ToString};
use alloc::vec;
use alloc::vec::Vec;
use core::fmt;
use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use crate::key::SigningKey;
use crate::manifest::{ListedFile, ReleaseManifest};
use crate::refusal::Refusal;
use crate::signatures::SignedDocument;
use crate::trust::{CheckedRelease, TrustStore};

pub const MANIFEST_FILE: &str = "manifest.json";
pub const SIGNATURES_FILE: &str = "manifest.signatures.json";
pub const SIGNING_KEY_SUFFIX: &str = ".signing-key.json";
const MAX_DOCUMENT_BYTES: u64 = 8 * 1024 * 1024;

#[derive(Debug)]
pub enum DirectoryProblem {
    Refused(Refusal),
    Io(PathBuf, io::Error),
    NotAPlainFile(PathBuf),
    SigningKeyInRelease(PathBuf),
    TooLarge(PathBuf),
}

impl fmt::Display for DirectoryProblem {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Refused(refusal) => refusal.fmt(f),
            Self::Io(path, error) => write!(f, "{}: {error}", path.display()),
            Self::NotAPlainFile(path) => {
                write!(f, "{}: neither a file nor a folder", path.display())
            }
            Self::SigningKeyInRelease(path) => {
                write!(f, "{}: a private key must not be released", path.display())
            }
            Self::TooLarge(path) => write!(f, "{}: too large", path.display()),
        }
    }
}

impl std::error::Error for DirectoryProblem {}

impl From<Refusal> for DirectoryProblem {
    fn from(refusal: Refusal) -> Self {
        Self::Refused(refusal)
    }
}

pub fn sign_directory(
    directory: &Path,
    product: &str,
    version: u64,
    key: &SigningKey,
) -> Result<ReleaseManifest, DirectoryProblem> {
    let mut files = Vec::new();
    for path in released_paths(directory)? {
        let location = directory.join(&path);
        if path.ends_with(SIGNING_KEY_SUFFIX) {
            return Err(DirectoryProblem::SigningKeyInRelease(location));
        }
        let mut hash = Sha256::new();
        let mut size = 0;
        read_in_parts(&location, |part| {
            size += part.len() as u64;
            hash.update(part);
            Ok(())
        })?;
        files.push(ListedFile::from_hash(&path, size, hash));
    }
    let manifest = ReleaseManifest::new(product, version, files)?;
    write_signed(
        &manifest.sign(key),
        &directory.join(MANIFEST_FILE),
        &directory.join(SIGNATURES_FILE),
    )?;
    Ok(manifest)
}

pub fn check_directory(
    directory: &Path,
    trust: &TrustStore,
) -> Result<CheckedRelease, DirectoryProblem> {
    let signed = read_signed(
        &directory.join(MANIFEST_FILE),
        &directory.join(SIGNATURES_FILE),
    )?;
    let release = trust.check_release(&signed)?;
    let present = released_paths(directory)?;
    let listed = release.manifest().files();
    if let Some(extra) = present
        .iter()
        .find(|path| !listed.iter().any(|file| file.path() == *path))
    {
        return Err(Refusal::UnlistedFile(extra.clone()).into());
    }
    for file in listed {
        if !present.iter().any(|path| path == file.path()) {
            return Err(Refusal::MissingFile(file.path().to_string()).into());
        }
        let mut check = file.start_check();
        read_in_parts(&directory.join(file.path()), |part| check.update(part))?;
        check.finish()?;
    }
    Ok(release)
}

pub fn signatures_path(document: &Path) -> PathBuf {
    document.with_extension("signatures.json")
}

pub fn read_signed(document: &Path, signatures: &Path) -> Result<SignedDocument, DirectoryProblem> {
    Ok(SignedDocument {
        document: read_document(document)?,
        signatures: read_document(signatures)?,
    })
}

pub fn write_signed(
    signed: &SignedDocument,
    document: &Path,
    signatures: &Path,
) -> Result<(), DirectoryProblem> {
    for (path, content) in [
        (document, &signed.document),
        (signatures, &signed.signatures),
    ] {
        fs::write(path, content).map_err(|error| DirectoryProblem::Io(path.into(), error))?;
    }
    Ok(())
}

pub fn read_document(path: &Path) -> Result<Vec<u8>, DirectoryProblem> {
    let failed = |error| DirectoryProblem::Io(path.into(), error);
    let mut content = Vec::new();
    File::open(path)
        .map_err(failed)?
        .take(MAX_DOCUMENT_BYTES + 1)
        .read_to_end(&mut content)
        .map_err(failed)?;
    if content.len() as u64 > MAX_DOCUMENT_BYTES {
        return Err(DirectoryProblem::TooLarge(path.into()));
    }
    Ok(content)
}

fn read_in_parts(
    path: &Path,
    mut each: impl FnMut(&[u8]) -> Result<(), Refusal>,
) -> Result<(), DirectoryProblem> {
    let failed = |error| DirectoryProblem::Io(path.into(), error);
    let mut file = File::open(path).map_err(failed)?;
    let mut buffer = vec![0; 64 * 1024];
    loop {
        match file.read(&mut buffer).map_err(failed)? {
            0 => return Ok(()),
            length => each(&buffer[..length])?,
        }
    }
}

fn released_paths(directory: &Path) -> Result<Vec<String>, DirectoryProblem> {
    let mut paths = Vec::new();
    collect_paths(directory, "", &mut paths)?;
    paths.retain(|path| path != MANIFEST_FILE && path != SIGNATURES_FILE);
    paths.sort();
    Ok(paths)
}

fn collect_paths(
    directory: &Path,
    prefix: &str,
    paths: &mut Vec<String>,
) -> Result<(), DirectoryProblem> {
    let failed = |error| DirectoryProblem::Io(directory.into(), error);
    for entry in fs::read_dir(directory).map_err(failed)? {
        let entry = entry.map_err(failed)?;
        let location = entry.path();
        let name = entry
            .file_name()
            .into_string()
            .map_err(|_| DirectoryProblem::NotAPlainFile(location.clone()))?;
        let path = alloc::format!("{prefix}{name}");
        let kind = entry.file_type().map_err(failed)?;
        if kind.is_dir() {
            collect_paths(&location, &alloc::format!("{path}/"), paths)?;
        } else if kind.is_file() {
            paths.push(path);
        } else {
            return Err(DirectoryProblem::NotAPlainFile(location));
        }
    }
    Ok(())
}
