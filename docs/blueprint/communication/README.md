---
title: "Communication"
description: "Where data passes between parties that do not automatically trust each other, and how v10r keeps account of it."
---

# Communication

A **crossing** is any point where data passes between two parties that do not automatically trust
each other: a browser and the application, the application and a database, one agent and another.
v10r keeps one list of its crossings and answers the seven questions of
[Secure by Design](../../foundation/secure-by-design.md) about each.

| File | Topics |
|------|--------|
| **[crossings.md](./crossings.md)** | • The crossing contract: seven questions, four kinds of answer, key exchange<br>• How to add a crossing<br>• What the gate test catches, and what it cannot show |

The list itself is code: `src/lib/server/crossings/`.
