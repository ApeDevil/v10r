---
title: "Crossings"
draft: true
description: "Every connection of v10r is declared once with seven security answers, and the build fails when code opens one that is not."
---

# Crossings

An application gains connections one by one: a provider here, a webhook there. Each is reasonable,
and after a year nobody can say how many there are or what protects them. v10r therefore declares
every crossing once, in `src/lib/server/crossings/`. A gate test compares the list with the code.

## The contract

`CrossingContract` names the two parties, says what travels, and answers seven questions, always in
this order:

| Question | It asks |
|---|---|
| **Remove** | Can this crossing not exist at all? |
| **Identify** | Who is asking, and what established that? |
| **Limit** | What is the least this party needs? |
| **Protect** | What stops someone from reading, changing or repeating it? |
| **Contain** | What stays safe when one part fails or a key is stolen? |
| **Replace** | How is the key, the algorithm or the access changed or withdrawn? |
| **Prove** | Which test, gate or measurement shows it? |

An answer says how far it holds:

| Standing | Meaning |
|---|---|
| `enforced` | Code or a test enforces it, and the answer names the file |
| `decided` | It holds by a decision or through the other party. No code of ours enforces it |
| `weak` | It holds in part, and the answer states the gap |
| `missing` | It does not hold, and the answer states the gap |

Write `weak` or `missing` when that is the truth. The list is useful because it shows where the work
is, not because it looks complete. Write each answer in plain words, without hosts, setting names or
account names: a public page reads the list.

**Key exchange** is stated apart from the answers. It is `unknown`, `stated by the provider` with the
source and the day it was read, or `measured` with the day and the runtime. Nothing is `measured`
yet. An offer by the provider does not show what a connection of ours really uses.

## Add a crossing

1. Ask first whether it can be avoided.
2. Add the contract to the file of its kind, such as `outside-service-crossings.ts`.
3. Under `code`, list the files that open the connection (`opens`), the places that accept a secret
   instead of a session (`accepts`), endpoints that ask for no secret (`serves`) and hosts the
   browser may reach (`browserHosts`). Write a function that checks a secret as `path.ts#name`. Every
   endpoint that calls it must then be declared too.
4. Run `bunx vitest run src/lib/server/crossings`.

The gate also stops at a package it does not know. Read whether the package opens connections, then
add it to one of the two lists in `crossing-scan.ts`.

## What the gate catches

It reads every module that the deployed server can load, and the content security policy. It fails
when

- a file calls `fetch`, opens a socket, looks up a name or imports the client of a provider, and no
  crossing declares that file;
- an endpoint reads a key or signature from a header or an address, compares a secret or calls a
  declared guard, and no crossing declares it;
- the browser may reach a host that belongs to no crossing;
- a declared file or function is gone, or no longer does what was declared.

Each of these is planted in the test itself, so the gate is seen to fail.

## What the gate cannot show

- **That a protection is strong enough.** It checks that the named file exists, not that it does what
  the answer says.
- **That a library opens no connection of its own.** A person judged each package once. An update can
  change that.
- **What a declared file does next.** A second connection in a file that is already declared passes.
- **A secret that arrives in a body, a path or a cookie**, unless the function that checks it is
  declared as a guard.
- **Code outside the deployed server**: components in the browser, scripts and child processes. For
  the browser, the content security policy is checked instead.
- **The MCP server on the own computer.** It talks to a program of the same person on the same
  machine, so no data passes between strangers. It is no crossing.
