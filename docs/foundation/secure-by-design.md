---
description: "Seven questions to answer when a change adds a connection, a secret, an endpoint or stored personal data."
---

# Secure by Design

Security is decided when a change is designed, not when it is reviewed. This page is the order in
which to ask the questions, with one good and one bad example for each from this repository. It is
written to be carried to another project.

> **Remove what need not exist. Know who is asking. Give the least. Protect what is sent and
> stored. Plan for a part that fails. Keep every key replaceable. Prove it.**

## When to ask

| The change adds… | Start with | Easily forgotten |
|---|---|---|
| A connection to another system | Remove, Identify, Protect | Who is at the other end, and how its key is replaced |
| A secret | Remove, Limit, Replace | What else the same secret opens |
| An endpoint | Identify, Limit, Prove | What an answer shows to someone who may not ask |
| Stored personal data | Remove, Limit, Contain | How it is deleted, and who else holds a copy |

Answer all seven; the table only says where the hard part usually is. "Nothing does" is an
allowed answer when it is written down as a gap.

## The seven questions, in order

An answer higher up makes the ones below it smaller or removes them.

### 1. Remove. Can it not exist at all?

What does not exist cannot be attacked, leaked or forgotten.

- **Good.** A document opened from a person's own folder stays there. The
  [portable workspace](../blueprint/desk/portable-workspace.md) keeps the only copy on the device, so
  there is no server copy to protect or to delete.
- **Bad.** The sign-in library's admin plugin was switched on although admin rights already came from
  the environment. It added about sixteen endpoints and a second way to become admin, one of which
  could act as another user. The environment already did the job, so the plugin is removed
  ([the two admin planes](../blueprint/security/topology.md#the-two-admin-planes-and-why-there-is-now-one)).

### 2. Identify. Who is asking, and what establishes it?

Name the party and the proof. A value the caller states about itself is not a proof.

- **Good.** An AI tool acts for the user of the session. The server fixes that user before the model
  runs, and the model cannot name another one, so text that misleads the model still reaches only that
  user's own files.
- **Bad.** One long-lived token shared by every caller, as the
  [separate Rust service](../blueprint/architecture/external-service.md) was first built. It shows that
  the caller knows the token. It does not show which caller that is, and whoever copies it is
  accepted until it is replaced.

### 3. Limit. What is the least they need?

Being known is not being allowed. Limit the records, the fields, the actions and the time.

- **Good.** A saved AI provider connection reaches the admin page as `PublicProviderConnection`, a
  type without the sealed key. A gate refuses any load that returns the key's field.
- **Bad.** Moving a desk file checked that the file belonged to the user, but not that the
  destination folder did. Being allowed one end of an action was taken for both. Every destination now
  passes `assertOwnedDestination`.

### 4. Protect. Can it be read, changed or replayed on the way or at rest?

These are three questions. Encryption answers the first; it need not answer the other two.

- **Good.** An upload ticket is signed over the file, the user, the size limit and its expiry, under a
  key used for nothing else. Changing any of them breaks the signature. It can be presented again until
  it expires, which is why it names one file and one user.
- **Bad.** Stored credentials were encrypted, but an envelope did not say which record it belonged to.
  Nobody could read one, yet anyone able to write to the database could copy it to another record,
  where it opened. New envelopes open only for their own record ([key ring](../blueprint/security/key-ring.md)).

### 5. Contain. What stays safe when a part fails or a key is stolen?

Assume the loss has happened, then describe what the thief still cannot do and what an outage may
never open.

- **Good.** A stolen session can use the account until it ends, but adding a passkey or another way
  in needs a proof made in the last ten minutes. When the store that lists revoked sessions does not
  answer, the session row decides; a session that neither confirms counts as signed out.
- **Bad.** Several signing keys are derived from the one sign-in secret. Losing a derived key exposes
  only its own purpose, but losing the root exposes every key that has no value of its own. This is accepted
  today and is the reason each purpose can be given its own key.

### 6. Replace. How are the key, the algorithm and the access changed or withdrawn?

A key that cannot be changed without an outage is never changed. Ask for all three: replacing a
key, moving to another algorithm, and ending one party's access now.

- **Good.** Each stored envelope names the key that sealed it. A new key seals while the old one still
  opens, a daily job seals everything again, and then the old key is removed. No credential is entered
  twice ([rotation](../blueprint/security/key-ring.md#rotation)).
- **Bad.** "Sign out everywhere" deleted the sessions, but each browser carried a signed copy that was
  trusted for up to five more minutes. Access was withdrawn in the database and not where it was
  checked. Revocation now has its own signal, read on each request.

An algorithm is replaced openly. A fallback to a weaker one is declared or refused, never silent.
v10r does not write cryptographic algorithms; it chooses maintained libraries and checks how they are
connected.

### 7. Prove. Which test, gate or measurement shows it?

A protection nobody checks is an intention. Prefer a check that fails when the protection is left
out, not only when it is wrong.

- **Good.** The `authz-coverage` gate fails the build for an endpoint without a guard or a written
  reason. It also runs each protected handler as a caller without the right, who must be refused
  before any database statement or outgoing request.
- **Bad.** Twenty-two tests showed that one user cannot reach another's desk files. Each passed `null`
  as the destination folder, so the gap of question 3 sat under all of them. Count what the tests
  leave out, not how many pass.

What a gate cannot show is part of the answer: see
[what they cannot do](../blueprint/security/gate-tests.md#what-they-cannot-do).

## Crossings

A **crossing** is any point where data passes between two parties that do not automatically trust
each other: a browser and the server, the server and a database, an agent and a tool, a remote
control and a garage door. The seven questions are asked once per crossing.

A **crossing contract** holds the seven answers for one crossing. Each protection in it names the code that
enforces it, and a weak or missing answer is written down as such.

A **transport proof** is a dated measurement of what protects the data on its way over one crossing.
Without one, say "stated by the provider" or "unknown". Calling a whole system secure, or
"post-quantum secure", is not an answer to any of the seven.

## When not to apply it in full

- **Nothing crosses and nothing is kept.** A layout change, a text, a calculation in the browser on
  data that stays there: skip it.
- **An existing crossing is used unchanged.** One more query over a database connection that already has its
  answers needs only Limit and Prove for the new data.
- **A throwaway trial** with invented data, no real secret and no public address. Ask again before it
  gets any of the three.

The size of the change is no reason: one line can open an endpoint. How much evidence an answer needs
depends on the risk, and a risk that cannot be read counts as high.

## What it relates to

| Page | It owns | This page's part |
|---|---|---|
| [Cost-Efficient Design](./cost-efficient-design.md) | How much work a request may cause | Both start by removing and end by proving. Cost bounds the work, security decides who may cause it. Saving never goes around a security check |
| [Software Assurance](./software-assurance.md) | What evidence shows, and how much a risk needs | Prove uses its words and its limits. That page decides the depth, this one names what has to be shown |
| [Threat model](../blueprint/security/threat-model.md) | What is worth attacking, by whom, and the accepted risks | Read it to answer Contain; add to it when an answer accepts a risk |
| [Security topology](../blueprint/security/topology.md) | Where each control lives | Read it before building a new control |
| [Gate tests](../blueprint/security/gate-tests.md) | The checks that fail the build | The first place to look for an answer to Prove |
| [Key ring](../blueprint/security/key-ring.md) | Stored credentials and their rotation | The worked example for Replace |

## What it does not give

Seven good answers describe a design. They do not show that the code follows it, that a library has
no flaw, or that nobody finds a path nobody wrote down. An outside review still finds what the
authors did not think to ask.
