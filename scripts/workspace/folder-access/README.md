# Folder access and its fallback

Can a page keep a person's documents in a folder they choose, and what does it do where the browser refuses?
Answer of 27 December 2026 for piece #599 of the Adaptive Workspace program (#597).

**Result.** Yes in Chromium browsers on the desktop. Firefox and Safari have no picker for a folder on disk,
on any device, so a local workspace there is open a copy, edit, download a copy. Chrome on Android has the
picker, but its files have no atomic save, and nobody has tried it here on a phone.

Each claim below is marked:

- **observed**: this folder's probe did it, on this machine, and [results.json](results.json) holds the answer;
- **documented**: a primary source says so, and it was not tried;
- **untested**: neither.

## Support matrix

| Environment | Pick a folder, read and write | Stay connected later | Fallback: open and download | Evidence |
|---|---|---|---|---|
| Chrome 159, Linux | yes | yes, see [Reconnecting](#reconnecting) | yes | **observed** (Chrome for Testing) |
| Chrome, Edge, Opera on Windows and macOS | since 86, 86, 72 | Chrome since 122 | yes | **documented** [1][2]; other refused folders, see [Refused places](#refused-places) |
| Brave on a computer | no picker; Brave switches the interface off, a flag (`brave://flags/#file-system-access-api`) brings it back | no | yes | **not tried here** |
| Firefox 140 ESR, Linux | no picker | no | yes | **observed**; still no picker in current 162, **documented** [1] |
| Safari 27.3, macOS | no picker | no | yes | **documented** [1]. WebKitGTK 2.52 on Linux behaved the same, **observed**, but it is not Safari |
| Chrome 159, Android | since 132 | **untested**; no source read here states it | yes; folder upload since 132 | **documented** [1][3] |
| Samsung Internet 31 | since 29 | **untested** | yes; folder upload since 29 | **documented** [1] |
| Firefox 162, Android | no picker | no | yes; folder upload since 142 | **documented** [1] |
| Safari 27.3, iPhone and iPad | no picker | no | yes; folder upload since 18.4; share sheet for files | **documented** [1] |
| Android WebView (in-app browsers) | off unless the host app adds it | **untested** | **untested**; no file sharing | **documented** [1][3] |
| Any browser, page not on HTTPS or localhost | no picker, and no handle type at all | no | file input and download exist | **observed** in Chrome |

No phone, tablet, Mac or Windows computer took part. Rows for them are never "observed".

Firefox and WebKit are not expected to follow soon. Mozilla called the disk pickers "harmful" [4]; its
implementation bug has no owner, although the "blocked" flag came off in 2026 [5]. WebKit's position is
"oppose" [6]. A user agent string is no guide to any of this. Test for `showDirectoryPicker` in the page.

`navigator.storage.getDirectory()` exists in far more browsers and is a different thing: browser-owned storage
the person cannot see, which clearing site data deletes. The program forbids documents there.

## What Chromium does with a chosen folder

All **observed** in Chrome 159 on Linux, with the real folder dialog and the real permission prompts.

### Choosing

- The picker needs a click. Without one: `SecurityError`.
- After the folder dialog, a write pick asks a second question, "Allow this site to edit files?", with
  "Don't Allow" as the default button.
- Cancelling the dialog, answering "Don't Allow" and picking a refused folder all reach the page as the same
  `AbortError`. The page cannot tell them apart, so its text must fit all three.
- A pick with `mode: 'read'` leaves writing at `prompt`.

### Refused places

| Place | Chrome's answer |
|---|---|
| Home folder, `Documents`, `Downloads`, `/`, `/etc`, `~/.ssh` | "Can't open this folder because it contains system files" |
| A folder inside `Documents` | allowed |

Chrome offers "Choose a different folder" itself. So guidance should say "make a new folder inside Documents",
never "choose Documents". Windows adds Program Files, the Windows folder and app data; macOS adds `Library` and
`Applications`, while iCloud Drive and `Library/CloudStorage` stay allowed (**documented** [7]).

### Children

- Folders and files can be created below the chosen folder, with Unicode names, dot files and `.sh` files too.
- `..`, a name with `/`, `aux.txt` and `x.lnk` are refused with `TypeError`, on Linux as well.
- Writing `.git/config` is refused with `SecurityError`.
- Symbolic links are left out of listings, and opening one gives `NotFoundError`. Nothing outside the folder was
  reachable.
- A file can be moved or renamed. A folder cannot: `move` does not exist on it.

### Saving

- `createWritable()` writes to `doc.md.crswap` beside the document. The document changes only when `close()`
  resolves, so that is the earliest moment for "Saved".
- Killing the browser in the middle of a write left the last saved version whole, and the `.crswap` file behind.
- Closing a file of some types makes Chrome contact Google's download check. [Piece #600](../../perf/workspace-storage/README.md) measured which: `.txt`, `.md`,
  `.csv` and `.json` stay local, while `.html`, `.svg`, `.sqlite` and `.xlsx` do not. "No network" holds for the page,
  not for the browser.
- Two writers with default options both succeed and the last `close()` wins silently.
  `createWritable({ mode: 'exclusive' })` refuses the second one with `NoModificationAllowedError`. That covers
  writers in this browser, not other programs.
- After another program changed the file, the earlier `File` object fails with `NotReadableError`, but a new write
  **is accepted and overwrites the change**. Comparing `lastModified` before writing is the page's own job.
- On Android, files "do not support atomic writes, or atomic renames" (**documented** [3]). The guarantee above
  must not be promised there.

### Reconnecting

The handle itself can be kept in IndexedDB. It holds a folder name and an opaque reference, no document content.

| Situation | Permission | What the person sees |
|---|---|---|
| Page reloaded | still granted | nothing |
| Browser restarted | `prompt` | after a click: "Allow this time", "Allow on every visit", "Don't allow" |
| Asked without a click | `prompt` | nothing; the page gets `SecurityError` |
| "Allow on every visit", then restarted | granted | nothing |
| "Don't allow", then asked again | `prompt` | the plain "edit files" question, not the three choices |
| Browser had crashed | `prompt` | the plain "edit files" question |
| Site data cleared | no handle left | the folder dialog again; the files are untouched |

The three-choice question lists **every** folder the site used last time, not only the one asked for.
Chrome may also withdraw access after a tab was long in the background, and an installed app keeps access without
the three choices (both **documented** [2], not tried).

### Losing access

| Event | Permission reads | Reading or writing gives |
|---|---|---|
| Person clicks "Remove access" in the address bar | `prompt` | `NotAllowedError`, also through a file handle held from before |
| Folder moved or renamed | **still `granted`** | `NotFoundError` |
| Another folder put at the same path | **still `granted`** | the other folder's files, with no warning |

A handle is a path, not an identity. A workspace needs its own identity file inside the folder, checked on every
reconnection before anything is written.

## The fallback

`page.html` shows it, and the probe ran it in Chrome, Firefox and WebKitGTK:

1. An ordinary file input opens a copy into memory.
2. The page says that changes are only in this tab, and questions leaving while they are.
3. "Download a copy" hands the browser a new file.

**Observed** in all three: the download held the edit, the original was unchanged, the server got no request
during editing, and local storage, session storage, cookies, IndexedDB, Cache Storage and private files stayed
empty.

Its limits, which the interface has to state:

- It never writes to the original. The person has two files and decides which one counts.
- The browser does not report whether a download finished. "Download started" is true, "Saved" is not.
- A crash or a closed tab loses everything since the last download. There is no recovery without keeping documents
  in the browser, which the program rules out.
- A folder input reads a whole folder once, with paths, and gives no way to write back. Chrome returned both
  fixture files with their paths. In Firefox and WebKitGTK the automation driver could not choose a folder, so that
  is **documented** [1] only.

## For the next pieces

1. Offer "Work in a folder" only when `showDirectoryPicker` exists. Otherwise offer the fallback under its own
   name, never as a lesser "save".
2. Handle `AbortError`, `NotAllowedError`, `NotFoundError` and `NotReadableError` as four different situations,
   and check an identity file after every reconnection.
3. Show "Saved" after `close()` resolves. Use exclusive writers, compare `lastModified` first, and ignore
   `.crswap` files in listings.
4. Reconnect behind a button. A page cannot restore access by itself unless the person chose "every visit".
5. Treat Chrome on Android as unproven until someone runs this on a phone.

## Still open

- Every real phone and tablet, Windows, macOS, and real Safari.
- Withdrawal after a long time in the background, and an installed app.
- Cloud-synced folders, network drives and removable disks.
- Site data was cleared through the browser's debugging interface, not its settings page.
- The question on leaving was tested with a made-up event, not by closing a tab.

## Run it again

About 50 seconds. It needs `xvfb-run`, `openbox`, `xdotool` and ImageMagick's `import`, and for the other two
engines `geckodriver` with Firefox and the package `webkit2gtk-driver`.

```bash
node --experimental-strip-types scripts/workspace/folder-access/probe.ts \
  [permissions files fallback-chromium fallback-firefox fallback-webkit] [--write results.json] [--shots <directory>]
```

`PLAYWRIGHT_CHROMIUM_EXECUTABLE`, `GECKODRIVER`, `FIREFOX`, `WEBKIT_DRIVER` and `WEBKIT_BROWSER` name other
binaries. Every folder is made in the temporary directory and deleted afterwards; the browser gets one of them as
its home. The prompts are answered by position in a 1000 × 700 window, so a new Chrome version can need new
positions: `--shots` shows where they are. Four full runs gave identical findings. Two others
stopped early on timing faults of the probe, since fixed; what they had found until then was the same.

## Sources

Read on 27 December 2026.

1. [MDN browser compatibility data 8.1.14](https://github.com/mdn/browser-compat-data), 17 December 2026.
2. [Persistent permissions for the File System Access API](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api), Chrome for Developers.
3. [Intent to Ship: File System Access on Android and WebView](https://groups.google.com/a/chromium.org/g/blink-dev/c/x3IcFv2jY6c), blink-dev.
4. [Mozilla standards position 154](https://github.com/mozilla/standards-positions/issues/154).
5. [Mozilla bug 1909237](https://bugzilla.mozilla.org/show_bug.cgi?id=1909237).
6. [Web features explorer: File system access](https://web-platform-dx.github.io/web-features-explorer/features/file-system-access), and [WebKit bug 231706](https://bugs.webkit.org/show_bug.cgi?id=231706).
7. [Chromium's list of refused folders](https://github.com/chromium/chromium/blob/main/chrome/browser/file_system_access/chrome_file_system_access_permission_context.cc).
