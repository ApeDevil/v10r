# Change the key without losing a secret: adoption guide

For `encryption-key-ring`. No package is needed, `node:crypto` is enough.

**Core files**

| File | Take |
|---|---|
| `src/lib/server/security/aes-gcm.ts` | The text names its key; an unnamed one is tried with every key; what counts as a key |
| `src/lib/server/security/envelope-reseal.ts` | Seal again and swap only if the row still holds the text that was read |
| `docs/blueprint/security/key-ring.md` | The order of a change: add the new key, move, look at the count, throw the old key away |

**Must hold**

1. New texts are sealed with the current key only and say which key it was, by a short digest of the key. Never store the key's place in the list.
2. Texts from before say nothing: try every key, and count what opens as due to be sealed again, also when the current key opened it.
3. **v10r does not bind a text to its row**, and neither card nor doc says so: a text copied to another row opens there. Give the row's identity as additional authenticated data
   (`setAAD`), built so that two different rows never give the same bytes, for example `JSON.stringify([owner, name])`. Old texts are bound once they are sealed again; mark the new form by its version.
4. Swap by comparison: `update … where … and sealed = <the text that was read>`. Count a row as moved only when the swap hit. Leave the time of change alone.
5. A swap that misses does **not** prove that the row is on the current key, as the doc and a comment say: a server with the old setting may have saved it. Go through the table again until nothing is left to move.
6. Move the bytes, not a decoded text. `TextDecoder` drops a leading byte order mark, so v10r's way changes such a secret.
7. No key opens it: say so, count it, keep the row. Only the person who owns it can replace it, and an old key may come back.
8. Refuse bad keys when starting: wrong length, not hex, only zeros, one key twice. `Buffer.from(text, 'hex')` stops silently at the first wrong character, so check the text first, and never put it into the error.
9. Errors of a database driver can carry the statement's parameters. Do not hand them on when they hold sealed text.

Added after the retry: end the passes at some limit with an error. A server with the old setting that keeps saving would otherwise keep them going.

Only for v10r: reading keys from the environment, the daily job, the list of tables to go through.
