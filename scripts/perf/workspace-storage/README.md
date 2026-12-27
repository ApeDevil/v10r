# How should a workspace in a person's own folder be stored?

The same documents as a folder of ordinary files and as one SQLite file, opened, edited, saved, searched, rebuilt
and interrupted through a real folder handle on disk: AW-03 (#600) of Adaptive Workspace & Resources (#597).

**Decision.** Ordinary files. No database and no WebAssembly.

1. **One file per document**, in the format the document already has (`.md`, `.csv`, `.json`).
2. **Save by replacing the file**: check that size and time on disk are the ones last seen, write the earlier text as a
   revision, then write the new text and `close()`. Closing swaps the file in one step.
3. **Two helper files that may be deleted at any time**: a listing (size, time and title of each document) and a text copy
   for search. The documents are the truth; both are rebuilt from them.
4. **End every name in a text extension**: `.md`, `.txt`, `.csv`, `.json`, `.jsonl`. Other names make the browser ask a server about each save (below).
5. **Work on the page up to the Desk's largest sheet; use a worker** for bigger tables and for rebuilding or searching thousands of documents. The code is the same: a folder handle can be sent to a worker.

Think again if a workspace needs many thousand documents checked in well under a second, questions across documents that a
text search cannot answer, or changes that must land in several documents together.

## Why SQLite does not pay here

SQLite is quick because it changes a few blocks of a file in place. A picked folder does not allow that:
[`createSyncAccessHandle`](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createSyncAccessHandle), which
[SQLite's own browser storage](https://sqlite.org/wasm/doc/trunk/persistence.md) builds on, belongs to the browser's private file
system. Asked in a worker, the browser opened a file there in place and refused one in the picked folder: "Access Handles may only be
created on temporary file systems". The private file system would keep the documents in the browser, which #597 rules out.

What is left is `createWritable`, and it copies. Changing 4 KB inside a file takes as long as the file is big:

| File | 4 KB | 1 MB | 10 MB | 50 MB | 200 MB |
|---|--:|--:|--:|--:|--:|
| ms | 2.4 | 12 | 91 | 440 | 1,679 |

So does appending to one growing log. The unit of saving is the file, and small files are the cheap ones.

## Times

Milliseconds in a worker, median of 9 (open and first search 5; scan, check and rebuild 5, with many documents 3).
Small: 100 notes of 2 KB. Many: 5,000 notes of 4 KB, 21 MB. Sheet: 26 × 1,000 cells, the Desk's largest, 0.55 MB. Table: 100,000 rows of 10 columns, 6.9 MB.
The sheet and the table each sit beside the 100 small notes.

| Step | Small: files, SQLite | Many: files, SQLite | Sheet: files, SQLite | Table: files, SQLite |
|---|--:|--:|--:|--:|
| reopen, list the documents | 12, 115 | 14, 209 | 12, 111 | 10, 134 |
| read one document | 1.8, 0.7 | 2.3, 1.1 | 3.3, 18 | 18, 137 |
| change one line or cell | 0.2, 0.3 | 0.3, 0.3 | 16, 0.3 | 12, 0.3 |
| **save it, with a revision** | 12, 9 | **14, 356** | 26, 19 | 140, 121 |
| bytes written by that save | 4 KB, 0.4 MB | 8 KB, 38 MB | 1.1, 1.4 MB | 13.8, 13.4 MB |
| first search | 2.7, 10 | 95, 13 | 8, 10 | 29, 10 |
| later search | 0.3, 0.5 | 4.2, 1.7 | 0.3, 0.6 | 1.0, 0.8 |
| check every file against the listing | 17, none | 702, none | 16, none | 17, none |
| search without the text copy | 26, none | 1,223, none | 25, none | 41, none |
| rebuild the helpers or the search index | 36, 14 | 1,525, 961 | 45, 51 | 119, 300 |

- **Files save at the price of the document, SQLite at the price of the workspace.** With 100 notes SQLite is a little faster; with 5,000 it is 26 times slower and writes 38 MB for one line. Its history lives in the same file and makes it grow.
- **SQLite is better at** questions over everything: its rebuild and first search are faster with many notes, and one changed cell costs it one row in the history instead of a whole earlier sheet.
- **Many files are slow to look at, not to save.** Each question about a file goes to another browser process. Asking for 32 at once cut the check of 5,000 from 2.4 s to 0.7 s. Show the listing first and check behind it.
- The first row of files includes starting the worker (about 8 ms), that of SQLite also loading the engine from the same machine.

**Is the page free?** Longest time the page could not run a timer, median, everything on the page (in a worker every one of them is below 3 ms):

| Step | Files | SQLite |
|---|--:|--:|
| change a cell in the largest Desk sheet | 11 | 0 |
| read, change, save the table | 5, 11, 9 | 175, 0, 6 |
| save among 5,000 notes | 0.1 | 28 |
| first search, rebuild among 5,000 notes | 77, 56 | 5, 639 |

## Memory

KB after garbage collection, engine memory included, beyond the empty page.

| After | Small: files, SQLite | Many: files, SQLite | Sheet: files, SQLite | Table: files, SQLite |
|---|--:|--:|--:|--:|
| opening | 88, 10,045 | 670, 47,586 | 88, 10,045 | 88, 18,622 |
| one save | 119, 10,143 | 703, 77,688 | 657, 10,737 | 13,575, 47,376 |
| one search | 337, 10,157 | 21,011, 77,702 | 1,411, 10,752 | 20,517, 47,391 |

The text copy holds every document in memory from the first search on. SQLite holds the whole workspace from the start, and WebAssembly memory never shrinks. Its engine is also about 0.5 MB of gzip to load.

## The browser asks a server about some names

One small text, replaced nine times under each name:

| Names | ms | Network |
|---|--:|---|
| `.txt` `.md` `.csv` `.json` `.jsonl` | 3 | none |
| `.html` `.svg` `.sqlite` `.db` `.bin` `.zip` `.gz` `.xlsx`, an unknown ending, no ending | 263 to 269 | one connection to `sb-ssl.google.com` per save |

This is Chromium's Safe Browsing check of files a page writes. The network here refuses that server, so 265 ms is the price of a
refused question, not of an answered one. What the question contains was not examined. A page cannot turn the check off, so
"no server calls while editing" holds only for the first row. An `.xlsx` export or a compressed backup is a deliberate
step where one check is acceptable; a revision or a recovery file is not. The SQLite file was called `.txt` in every table above, so that this does not count against it.

## Interrupted and damaged

The browser was killed (`SIGKILL`) 40 times for each store while it saved the sheet over and over.

| | Files | SQLite |
|---|--:|--:|
| document or database whole | 40 of 40 | 40 of 40 |
| a save reported as done and then missing | 0 | 0 |
| on disk newer than the last save reported | 1 | 9 |
| hidden half-written copy (`.crswap`) left behind | 13 | 26 |
| listing out of date | 40, one document reread | none kept |

- A save is done when `close()` answers, not before.
- Left-over `.crswap` files have to be ignored when listing. They may hold document text. Removing them needs care: another window may be saving.
- The listing is not written with each save (4 to 17 ms more); the check on opening finds the one changed file.
- Document, revision and listing are three files and never change together. The order above makes every stopping point safe: at worst there is one revision too many.

One 4 KB block turned to zeros among 5,000 documents: with files one document is lost. In the SQLite file, six places lost
all 5,000 (the first block), 2, 116, 2, 2 and 0.

## Limits

- **Revisions of large tables are whole copies.** Ten of the table are 69 MB. #603 should bound revisions by bytes as well as by number. Compressing one would make it 2.8 MB, but under `.gz` it meets the check above.
- **The check before saving is not a lock.** Another program can write between the check and `close()`. Two windows of the same browser can agree through [Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API); other programs cannot.
- Size and time miss a change that keeps both.
- A killed browser is not a power cut: what the disk itself still held back was not tested.
- One Linux machine (4 shared cores), Chromium 159, files already in the system's cache. No Windows or macOS, no virus scanner, no synchronized or network folder, no phone, no other browser. #599 covers which browsers can open a folder at all.
- Synthetic text and numbers. Formulas were not recalculated: that costs the same for both stores.
- SQLite ran with its history as changed rows and its search index built in, its best case here. The files' first version asked for one file at a time; the table shows the version with 32 at once.
- `structured-files.ts` is the measured fixture, not the product's store. #601 defines that contract.

## Run

```bash
node --experimental-strip-types scripts/perf/workspace-storage-probe.ts                                  # everything, printed, about 5 minutes
node --experimental-strip-types scripts/perf/workspace-storage-probe.ts --only times --kinds many --write # a part, about a minute, kept in results.json
```

It needs Xvfb, openbox and xdotool: a page may write to a folder only after the browser's own prompt, which the probe answers with the
keyboard in a browser of its own. Every folder it touches is one it made and removes. The pinned SQLite build comes from npm into a temporary folder.
Both stores must end with the same edited document; `results.json` keeps the hash of each. `workspace-storage.test.ts` checks the file store without a browser.
