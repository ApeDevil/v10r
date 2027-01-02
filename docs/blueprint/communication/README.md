---
description: "Where data passes between parties that do not automatically trust each other, and how v10r keeps account of it."
---

# Communication

A **crossing** is any point where data passes between two parties that do not automatically trust
each other: a browser and the application, the application and a database, one agent and another.
v10r keeps one list of its crossings and answers the seven questions of
[Secure by Design](../../foundation/secure-by-design.md) about each. The list itself is code:
`src/lib/server/crossings/`.

## The path

Five steps lead from "what do we talk to?" to "how do we know it is protected?". Start with the
first. Take the others when a crossing needs them, the weakest one first.

| Step | The question | Guide | Pattern |
|---|---|---|---|
| **1. Declare** | What do we talk to, and what protects it? | [Crossings](./crossings.md) | `crossing-contract` |
| **2. Identify** | Who is asking? | [Caller identity](../architecture/external-service.md#caller-identity) between two services, [Device link](./device-link.md) between two devices | `caller-identity`, `device-link` |
| **3. Protect** | Can someone read, change or repeat it? | [Device link](./device-link.md) for messages, [Signed updates](./signed-updates.md) for files | `device-link`, `signed-update` |
| **4. Replace** | How does a key or an algorithm go? | [Replaceable cryptography](./replaceable-cryptography.md), and [a new key for devices in use](./signed-updates.md#replacing-a-key) | `replaceable-cryptography` |
| **5. Prove** | What did somebody really measure or test? | [Transport proof](./transport-proof.md) | `transport-proof` |

The [crossings showcase](/showcases/crossings) lets you attack a message and a garage door, with each
protection on or off.

**Not done yet:** no live connection has been measured, the caller identity is switched off and has never checked
a real token, and neither the device link nor the signed update has run on a real device or been reviewed by
someone from outside.

## The guides

| File | Topics |
|------|--------|
| **[crossings.md](./crossings.md)** | • The crossing contract: seven questions, four kinds of answer, key exchange<br>• How to add a crossing<br>• What the gate test catches, and what it cannot show |
| **[device-link.md](./device-link.md)** | • A remote control and a garage door, a temperature sensor and its home hub<br>• Eight attacks and the protection that stops each<br>• Pairing, sessions, hybrid key exchange, lost messages<br>• The Rust library, its audit status, the WebAssembly build and the browser module |
| **[replaceable-cryptography.md](./replaceable-cryptography.md)** | • Three rules: never implement an algorithm, every value names its algorithm or key, no silent fallback<br>• The typed list of every algorithm in use and the gate that holds it<br>• Today's choice per purpose, with dates and sources<br>• What waits for others: certificates, passkeys, web push |
| **[signed-updates.md](./signed-updates.md)** | • A garage door that accepts new firmware only when it is genuine<br>• Two signatures, and what each check refuses<br>• Replacing a key on devices already in use<br>• An open device whose owner trusts their own key<br>• The Rust library and command-line tool, and their audit status |
| **[transport-proof.md](./transport-proof.md)** | • Measure which key exchange a host supports: hybrid, classical only or not reachable<br>• How the owner runs it, and where the dated results go<br>• What a result does not show |
