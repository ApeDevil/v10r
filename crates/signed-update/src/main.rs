use std::error::Error;
use std::ffi::OsString;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use getrandom::{rand_core::UnwrapErr, SysRng};
use v10r_signed_update::release_directory::{
    check_directory, read_document, read_signed, sign_directory, signatures_path, write_signed,
    DirectoryProblem, SIGNING_KEY_SUFFIX,
};
use v10r_signed_update::{KeyChange, MakerKeys, PublicKey, SigningKey, TrustStore};

const USAGE: &str = "\
signed-update: sign a release, and refuse one that is not genuine

For the maker:
  new-key NAME [--test-only]
      writes NAME.signing-key.json (secret) and NAME.public-key.json
  sign FOLDER --product NAME --version NUMBER --key FILE
      writes manifest.json and manifest.signatures.json into FOLDER
  change-keys FILE --product NAME --number NUMBER --release-key FILE... --root-key FILE... --key FILE
      writes the new list of maker keys, signed by a current root key

For the device:
  trust FILE --product NAME --release-key FILE... --root-key FILE... [--test-only]
      starts the list of keys this device trusts
  check FOLDER --trust FILE
      checks a release and changes nothing
  record-installed FOLDER --trust FILE
      checks a release and remembers its version
  accept-key-change FILE --trust FILE
      replaces the maker keys
  trust-owner-key FILE --trust FILE
      lets the owner sign releases too; for someone at the device only

Exit status: 0 accepted or done, 1 refused or failed, 2 wrong use.";

type Outcome = Result<String, Box<dyn Error>>;

#[derive(Default)]
struct Options {
    target: Option<PathBuf>,
    product: Option<String>,
    version: Option<u64>,
    number: Option<u64>,
    key: Option<PathBuf>,
    trust: Option<PathBuf>,
    release_keys: Vec<PathBuf>,
    root_keys: Vec<PathBuf>,
    test_only: bool,
}

impl Options {
    fn read(mut parser: lexopt::Parser) -> Result<Self, lexopt::Error> {
        use lexopt::prelude::*;
        let mut options = Self::default();
        while let Some(argument) = parser.next()? {
            match argument {
                Value(value) if options.target.is_none() => options.target = Some(value.into()),
                Long("product") => options.product = Some(parser.value()?.string()?),
                Long("version") => options.version = Some(parser.value()?.parse()?),
                Long("number") => options.number = Some(parser.value()?.parse()?),
                Long("key") => options.key = Some(parser.value()?.into()),
                Long("trust") => options.trust = Some(parser.value()?.into()),
                Long("release-key") => options.release_keys.push(parser.value()?.into()),
                Long("root-key") => options.root_keys.push(parser.value()?.into()),
                Long("test-only") => options.test_only = true,
                other => return Err(other.unexpected()),
            }
        }
        Ok(options)
    }

    fn maker_keys(&self) -> Result<MakerKeys, Box<dyn Error>> {
        Ok(MakerKeys::new(
            read_public_keys(&self.release_keys)?,
            read_public_keys(&self.root_keys)?,
        )?)
    }
}

fn required<T>(value: Option<T>, name: &str) -> Result<T, lexopt::Error> {
    value.ok_or_else(|| lexopt::Error::Custom(format!("{name} is missing").into()))
}

fn main() -> ExitCode {
    let mut parser = lexopt::Parser::from_env();
    let outcome = match parser.next() {
        Ok(Some(lexopt::Arg::Value(command))) => run(command, parser),
        Ok(Some(lexopt::Arg::Long("help") | lexopt::Arg::Short('h'))) => Ok(USAGE.into()),
        Ok(_) => Err(lexopt::Error::Custom("no command given, see --help".into()).into()),
        Err(error) => Err(error.into()),
    };
    match outcome {
        Ok(message) => {
            println!("{message}");
            ExitCode::SUCCESS
        }
        Err(error) => {
            let refused = error
                .downcast_ref::<DirectoryProblem>()
                .is_some_and(|problem| matches!(problem, DirectoryProblem::Refused(_)))
                || error.is::<v10r_signed_update::Refusal>();
            eprintln!("{}: {error}", if refused { "REFUSED" } else { "error" });
            ExitCode::from(if error.is::<lexopt::Error>() { 2 } else { 1 })
        }
    }
}

fn run(command: OsString, parser: lexopt::Parser) -> Outcome {
    let options = Options::read(parser)?;
    let target = required(options.target.clone(), "the file or folder to work on")?;
    match command.to_str() {
        Some("new-key") => new_key(&target, options.test_only),
        Some("sign") => sign(&target, options),
        Some("change-keys") => change_keys(&target, options),
        Some("trust") => start_trust(&target, options),
        Some("check") => check(&target, options),
        Some("record-installed") => record_installed(&target, options),
        Some("accept-key-change") => accept_key_change(&target, options),
        Some("trust-owner-key") => trust_owner_key(&target, options),
        _ => Err(lexopt::Error::Custom("unknown command, see --help".into()).into()),
    }
}

fn new_key(name: &Path, test_only: bool) -> Outcome {
    let with_suffix = |suffix: &str| {
        let mut path = name.as_os_str().to_owned();
        path.push(suffix);
        PathBuf::from(path)
    };
    let secret_path = with_suffix(SIGNING_KEY_SUFFIX);
    refuse_inside_a_repository(&secret_path)?;
    let mut random = UnwrapErr(SysRng);
    let key = if test_only {
        SigningKey::generate_test_only(&mut random)
    } else {
        SigningKey::generate(&mut random)
    };
    write_secret(&secret_path, &key.to_secret_json())?;
    fs::write(with_suffix(".public-key.json"), key.public().to_json())?;
    Ok(format!("created key {}", key.public().id()))
}

fn refuse_inside_a_repository(path: &Path) -> Result<(), Box<dyn Error>> {
    let folder = match path.parent() {
        Some(folder) if !folder.as_os_str().is_empty() => folder,
        _ => Path::new("."),
    };
    let folder = fs::canonicalize(folder)?;
    if folder.ancestors().any(|above| above.join(".git").exists()) {
        return Err("a private key must not be created inside a Git repository".into());
    }
    Ok(())
}

fn write_secret(path: &Path, content: &[u8]) -> std::io::Result<()> {
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let mut file = options.open(path)?;
    file.write_all(content)?;
    file.sync_all()
}

fn sign(folder: &Path, options: Options) -> Outcome {
    let product = required(options.product, "--product")?;
    let version = required(options.version, "--version")?;
    let key = read_signing_key(&required(options.key, "--key")?)?;
    let manifest = sign_directory(folder, &product, version, &key)?;
    Ok(format!(
        "signed {product} version {version}, {} files, with key {}",
        manifest.files().len(),
        key.public().id()
    ))
}

fn change_keys(file: &Path, options: Options) -> Outcome {
    let keys = options.maker_keys()?;
    let product = required(options.product, "--product")?;
    let number = required(options.number, "--number")?;
    let root = read_signing_key(&required(options.key, "--key")?)?;
    let signed = KeyChange::new(&product, number, keys).sign(&root);
    write_signed(&signed, file, &signatures_path(file))?;
    Ok(format!("signed key change {number} for {product}"))
}

fn start_trust(file: &Path, options: Options) -> Outcome {
    let keys = options.maker_keys()?;
    let product = required(options.product, "--product")?;
    let trust = if options.test_only {
        TrustStore::new_for_tests(&product, keys)?
    } else {
        TrustStore::new(&product, keys)?
    };
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(file)?
        .write_all(&trust.to_json())?;
    Ok(format!("{product} trusts its maker's keys"))
}

fn check(folder: &Path, options: Options) -> Outcome {
    let (_, trust) = read_trust(options)?;
    let release = check_directory(folder, &trust)?;
    Ok(format!(
        "genuine: {} version {}",
        release.manifest().product(),
        release.manifest().version()
    ))
}

fn record_installed(folder: &Path, options: Options) -> Outcome {
    let (path, mut trust) = read_trust(options)?;
    let release = check_directory(folder, &trust)?;
    trust.record_installed(&release)?;
    replace_file(&path, &trust.to_json())?;
    Ok(format!("installed version {}", trust.installed_version()))
}

fn accept_key_change(file: &Path, options: Options) -> Outcome {
    let (path, mut trust) = read_trust(options)?;
    trust.accept_key_change(&read_signed(file, &signatures_path(file))?)?;
    replace_file(&path, &trust.to_json())?;
    Ok(format!("accepted key change {}", trust.key_change_number()))
}

fn trust_owner_key(file: &Path, options: Options) -> Outcome {
    let (path, mut trust) = read_trust(options)?;
    let key = PublicKey::from_json(&read_document(file)?)?;
    let id = key.id().clone();
    trust.trust_owner_key(key)?;
    replace_file(&path, &trust.to_json())?;
    Ok(format!("trusts owner key {id}"))
}

fn read_signing_key(path: &Path) -> Result<SigningKey, Box<dyn Error>> {
    let secret = zeroize::Zeroizing::new(read_document(path)?);
    Ok(SigningKey::from_secret_json(&secret)?)
}

fn read_public_keys(paths: &[PathBuf]) -> Result<Vec<PublicKey>, Box<dyn Error>> {
    paths
        .iter()
        .map(|path| Ok(PublicKey::from_json(&read_document(path)?)?))
        .collect()
}

fn read_trust(options: Options) -> Result<(PathBuf, TrustStore), Box<dyn Error>> {
    let path = required(options.trust, "--trust")?;
    let trust = TrustStore::from_json(&read_document(&path)?)?;
    Ok((path, trust))
}

fn replace_file(path: &Path, content: &[u8]) -> std::io::Result<()> {
    let mut beside = path.as_os_str().to_owned();
    beside.push(".new");
    let beside = PathBuf::from(beside);
    let mut file = fs::File::create(&beside)?;
    file.write_all(content)?;
    file.sync_all()?;
    fs::rename(beside, path)
}
