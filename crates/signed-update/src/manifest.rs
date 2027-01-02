use alloc::collections::BTreeSet;
use alloc::string::{String, ToString};
use alloc::vec::Vec;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::key::SigningKey;
use crate::refusal::Refusal;
use crate::signatures::{SignedDocument, Statement};

const FORMAT: &str = "v10r.signed-update.manifest/1";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ListedFile {
    path: String,
    size: u64,
    sha256: String,
}

impl ListedFile {
    pub fn from_content(path: &str, content: &[u8]) -> Self {
        let mut hash = Sha256::new();
        hash.update(content);
        Self::from_hash(path, content.len() as u64, hash)
    }

    pub(crate) fn from_hash(path: &str, size: u64, hash: Sha256) -> Self {
        Self {
            path: path.to_string(),
            size,
            sha256: base16ct::lower::encode_string(&hash.finalize()),
        }
    }

    pub fn path(&self) -> &str {
        &self.path
    }

    pub fn size(&self) -> u64 {
        self.size
    }

    pub fn start_check(&self) -> FileCheck<'_> {
        FileCheck {
            listed: self,
            seen: 0,
            hash: Sha256::new(),
        }
    }
}

pub struct FileCheck<'file> {
    listed: &'file ListedFile,
    seen: u64,
    hash: Sha256,
}

impl FileCheck<'_> {
    pub fn update(&mut self, part: &[u8]) -> Result<(), Refusal> {
        self.seen = self.seen.saturating_add(part.len() as u64);
        if self.seen > self.listed.size {
            return Err(self.changed());
        }
        self.hash.update(part);
        Ok(())
    }

    pub fn finish(self) -> Result<(), Refusal> {
        let changed = self.changed();
        let seen = ListedFile::from_hash(&self.listed.path, self.seen, self.hash);
        if seen == *self.listed {
            Ok(())
        } else {
            Err(changed)
        }
    }

    fn changed(&self) -> Refusal {
        Refusal::ChangedFile(self.listed.path.clone())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReleaseManifest {
    format: String,
    product: String,
    version: u64,
    files: Vec<ListedFile>,
}

impl ReleaseManifest {
    pub fn new(product: &str, version: u64, files: Vec<ListedFile>) -> Result<Self, Refusal> {
        let manifest = Self {
            format: FORMAT.into(),
            product: product.into(),
            version,
            files,
        };
        manifest.check_paths()?;
        Ok(manifest)
    }

    pub(crate) fn from_json(json: &[u8]) -> Result<Self, Refusal> {
        const UNREADABLE: Refusal = Refusal::Unreadable("manifest");
        let manifest: Self = serde_json::from_slice(json).map_err(|_| UNREADABLE)?;
        if manifest.format != FORMAT {
            return Err(UNREADABLE);
        }
        manifest.check_paths()?;
        Ok(manifest)
    }

    pub fn sign(&self, key: &SigningKey) -> SignedDocument {
        let document = serde_json::to_vec_pretty(self).expect("a manifest is plain text");
        SignedDocument::sign(Statement::Release, document, key)
    }

    pub fn product(&self) -> &str {
        &self.product
    }

    pub fn version(&self) -> u64 {
        self.version
    }

    pub fn files(&self) -> &[ListedFile] {
        &self.files
    }

    fn check_paths(&self) -> Result<(), Refusal> {
        if self.files.is_empty() {
            return Err(Refusal::Unreadable("manifest"));
        }
        let mut seen = BTreeSet::new();
        for file in &self.files {
            if !stays_inside_the_release(&file.path) {
                return Err(Refusal::UnsafePath(file.path.clone()));
            }
            if !seen.insert(file.path.to_lowercase()) {
                return Err(Refusal::ListedTwice(file.path.clone()));
            }
        }
        Ok(())
    }
}

fn stays_inside_the_release(path: &str) -> bool {
    !path.contains(['\\', ':'])
        && !path.chars().any(char::is_control)
        && path
            .split('/')
            .all(|part| !part.is_empty() && part != "." && part != "..")
}
