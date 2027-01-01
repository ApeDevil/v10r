---
draft: true
title: "Licensing an Open-Source Project"
description: "Choose a licence for each part of a project (hardware, firmware, software, docs) and know what it allows and asks for."
---

# Licensing an Open-Source Project

Which licence fits which part of a project, what it lets others do, and what it asks of them. The
worked example is LYNXware: keyboard hardware, its firmware and its website.

> **This is not legal advice.** It explains the licences in plain words and links the official text
> behind each claim. Where the two differ, the official text counts. Ask a lawyer before you rely on
> it for a contract, a dispute or a product you sell.

Without a licence a public repository is not open source: the author keeps all rights, and nobody
else may copy, change or pass on the work
([GitHub Docs](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository#choosing-the-right-license)).

## Start from what you want

| You want | Kind of licence | Software | Hardware | Docs and pictures |
|---|---|---|---|---|
| Whoever passes on a changed version keeps it open too | Share-alike (also: copyleft, reciprocal) | GPL-3.0-or-later | CERN-OHL-S-2.0 | CC-BY-SA-4.0 |
| The same, and also when the changed version only runs as a service | Share-alike over a network | AGPL-3.0-or-later | – | – |
| Anyone may do anything, closed products included, if the notice stays | Permissive | MIT | CERN-OHL-P-2.0 | CC-BY-4.0 |

Both kinds allow commercial use. Every open-source licence does
([OSI FAQ](https://opensource.org/faq#commercial)). The question is only whether a changed version
may be closed. CERN-OHL-W is a middle way for hardware: weakly reciprocal
([CERN OHL](https://cern-ohl.web.cern.ch/)).

### "Like Linux" does not mean "anything goes"

Linux is a share-alike project. Its kernel is under the GPL, version 2 only, with a note that
exempts programs which merely call it
([COPYING](https://github.com/torvalds/linux/blob/master/COPYING)). A changed version that is
distributed or published has to stay under the GPL
([GPL-2.0, section 2b](https://www.gnu.org/licenses/old-licenses/gpl-2.0.html#section2)). The licence
where almost anything goes is MIT.

### What share-alike asks for, and when

| You… | GPL-3.0 | CERN-OHL-S-2.0 |
|---|---|---|
| Use it, or change it for yourself | No duty ([section 2](https://www.gnu.org/licenses/gpl-3.0.html#section2)) | No duty to publish. It starts when you pass on the design or a product (sections 3.2 and 4) |
| Pass on a changed version | Keep the notices, say that you changed it and when, license the whole under the GPL ([section 5](https://www.gnu.org/licenses/gpl-3.0.html#section5)) | Keep the notices, say what you changed and when, license the whole under the same licence (section 3.3) |
| Pass on a program or a product | Give the source to those who receive it ([section 6](https://www.gnu.org/licenses/gpl-3.0.html#section6)) | Give the complete source, or say where it is (section 4) |

The CERN sections are in the [CERN-OHL-S-2.0 text](https://spdx.org/licenses/CERN-OHL-S-2.0.html).

Two limits surprise people. Nobody has to send changes back to you: they owe the source to the
people they gave the work to. And nobody has to ask you first.

## Three worked examples

### Hardware: CERN-OHL-S-2.0

Covers schematics, board layouts, enclosures and everything else needed to make the object.

**Why this one.** The GPL speaks of programs and object code. CERN-OHL-S speaks of designs, of
making a product and of the product itself, so the duty also reaches someone who only sells the
finished keyboard.

Someone who builds on it:

- may make, change, use and sell it ([sections 3, 4 and 7.1](https://spdx.org/licenses/CERN-OHL-S-2.0.html)).
- keeps your notices and adds one that says what they changed and when (section 3.3).
- gives each buyer the complete design source or the address where it is (section 4). That means the
  files in the form used for editing, not only the production files (section 1.8).
- may use ordinary parts that anyone can buy without opening those parts (section 1.7).

Put the address of your design files in a notice, and ask for it to be shown on the product. The
licence then requires a maker to show it in the way you specify (section 4):

```text
Copyright 2027 <name>
SPDX-License-Identifier: CERN-OHL-S-2.0
Source location: https://github.com/<owner>/<repository>
Show this source location on the board or in its documentation.
```

### Firmware: GPL-3.0-or-later

**Why this one.** Firmware is a program, and the GPL is made for programs. Version 3 also protects
the owner of a device. Whoever sells a consumer product with this firmware has to supply what is
needed to install a changed version on it, keys included, unless nobody can change it any more, as
in read-only memory ([section 6](https://www.gnu.org/licenses/gpl-3.0.html#section6)). "Or later" lets users choose a
newer version of the GPL if one appears
([section 14](https://www.gnu.org/licenses/gpl-3.0.html#section14)).

Someone who builds on it:

- may flash, change and share it, and sell devices that contain it.
- marks the changed version and keeps the whole under the GPL (section 5).
- gives the source along with the binary or the device, together with the build scripts (sections 1
  and 6).

Check the libraries before you choose. A closed radio or chip library linked into the firmware needs
[an extra permission](#closed-libraries-inside-a-gpl-program).

### Software, the website: GPL-3.0-or-later

**Why this one.** Same language, same rules as the firmware, and code can move between the two.

Someone who builds on it may run their own changed site. If they pass on its code, sections 5 and 6
apply as above.

**Visitors get no right to the server's code.** Using a site over a network without receiving a copy
is not "conveying" ([section 0](https://www.gnu.org/licenses/gpl-3.0.html#section0)), and only
conveying starts the duty to give source. So another operator can change your code, run it as their
site and keep the changes closed. What the site sends to the browser is different: scripts are
copies that the visitor receives. We read that as conveying, so an operator who sends compressed
GPL scripts should link their readable source.

**AGPL-3.0 closes that gap.** Whoever changes the program and lets others use it over a network has
to offer those users the source of the changed version
([section 13](https://www.gnu.org/licenses/agpl-3.0.html#section13),
[why the FSF wrote it](https://www.gnu.org/licenses/why-affero-gpl.html)). Choose it when a hosted,
closed copy is the thing you want to prevent. Choose the GPL when the site mainly presents the
project.

### Documentation and pictures: CC-BY-SA-4.0

For manuals, photos, drawings and rendered pictures. Others may share and change them, also
commercially. They name you, link the licence, say what they changed and share their version under
the same terms ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)).

- Do not use it for code or for the hardware itself. Creative Commons advises against both
  ([CC FAQ](https://creativecommons.org/faq/#can-i-apply-a-creative-commons-license-to-software)).
- It mixes with the GPL in one direction only. CC-BY-SA-4.0 material can go into a GPL-3.0 work,
  GPL material cannot go into a CC-BY-SA text
  ([compatible licences](https://creativecommons.org/compatible-licenses/)). Code samples that people
  should paste into the firmware are easier to use when they carry the firmware's licence.

## Several licences in one project

### Say it per path, in a form tools can read

[SPDX](https://spdx.org/licenses/) gives every licence a short name.
[REUSE](https://reuse.software/spec-3.3/) says where to write it, so that every file answers for
itself:

- The full text of each licence lies in `LICENSES/`, named after its short name.
- Each file names its holder and licence in a comment at the top.
- A file that cannot hold a comment gets a neighbour: `board.png.license`.
- Whole folders go into `REUSE.toml`:

```toml
version = 1

[[annotations]]
path = "hardware/**"
SPDX-FileCopyrightText = "2027 <name>"
SPDX-License-Identifier = "CERN-OHL-S-2.0"

[[annotations]]
path = "firmware/**"
SPDX-FileCopyrightText = "2027 <name>"
SPDX-License-Identifier = "GPL-3.0-or-later"

[[annotations]]
path = ["docs/**", "pictures/**"]
SPDX-FileCopyrightText = "2027 <name>"
SPDX-License-Identifier = "CC-BY-SA-4.0"
```

`reuse lint`, from the [REUSE tool](https://github.com/fsfe/reuse-tool), lists the files that are
missing something. Add a short table of folder and licence to the README for people. In a combined
expression, `AND` means both licences apply, `OR` lets the user choose, and `WITH` adds an exception
([SPDX expressions](https://spdx.github.io/spdx-spec/v3.0.1/annexes/spdx-license-expressions/)).

Separate works can lie side by side in one repository or download without one licence spreading to
the other. The GPL calls that an aggregate
([section 5](https://www.gnu.org/licenses/gpl-3.0.html#section5)). Code linked into one program is
not separate.

### Closed libraries inside a GPL program

The GPL covers the whole program, and a library that exists only as a binary cannot meet it. The GPL
makes an exception for system libraries
([section 1](https://www.gnu.org/licenses/gpl-3.0.html#section1)), but do not assume that a chip
maker's radio library is one.

The copyright holders can allow the combination with an additional permission
([section 7](https://www.gnu.org/licenses/gpl-3.0.html#section7)). SPDX lists a
[ready wording](https://spdx.org/licenses/GPL-3.0-linking-exception.html) in which you name the
library and its licence. Files then say `GPL-3.0-or-later WITH GPL-3.0-linking-exception`.

- **Only holders can grant it.** GPL code from someone else in the same program needs that person's
  permission as well. Settle this before you accept the first contribution.
- **The library keeps its own terms.** Read whether you may pass the binary on at all. If not, leave
  it out and describe where to get it.

### MIT code inside a GPL project

This works, and it is how a GPL website can take patterns from v10r, which is MIT. MIT is
[compatible with the GPL](https://www.gnu.org/licenses/license-list.html#Expat).

- Keep the MIT copyright line and the permission text with the parts you took. That is the
  [only condition](https://spdx.org/licenses/MIT.html).
- The project as a whole is passed on under the GPL. The MIT parts stay MIT for anyone who takes them
  out again.
- The other way round does not work: GPL code in an MIT project puts the combined program under the
  GPL (section 5).

For npm packages, a build step can collect the notices. v10r does it in
`scripts/build/third-party-licenses.ts`.

## What a licence does not protect

**Name and logo.** An open licence gives away the work, not the identity. CERN-OHL-S forbids using
the licensor's name or logo beyond the required notices and what the law allows
([section 8.2](https://spdx.org/licenses/CERN-OHL-S-2.0.html)), CC-BY-SA leaves trademark rights out
([section 2b](https://creativecommons.org/licenses/by-sa/4.0/legalcode.en#s2b)), and the GPL lets you
add a term that withholds them
([section 7e](https://www.gnu.org/licenses/gpl-3.0.html#section7)). Whether you hold a trademark at all
is decided by trademark law, not by the licence. A short policy in `TRADEMARKS.md` tells people what
you expect:

```markdown
# Name and logo

The licences of this project cover the work, not the name <Project> or its logo.

You may, without asking:
- say that your version is "based on <Project>" and link to it
- write about <Project> and show its logo when you mean this project

Please do not:
- name your changed version <Project>, or a name that is easily confused with it
- use the logo on a product we did not make
- suggest that we made, tested or approved your version
```

**Art with reserved rights.** A mascot or a logo can stay yours inside an open repository if nobody
can mistake it for the open part:

1. Keep it in a folder of its own, for example `brand/`.
2. Mark it there with a licence name of your own. REUSE asks for the form `LicenseRef-…` and a text in
   `LICENSES/`, such as `LICENSES/LicenseRef-AllRightsReserved.txt`.
3. Name the folder in the README table as not open.
4. Make the project build without it, with a neutral placeholder. Otherwise nobody else can pass on
   a working copy.

On GitHub, others can still view and fork a public repository, reserved art included
([GitHub terms, D.5](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#5-license-grant-to-other-users)).
What must not be seen does not belong there. For art by *other* people, keep a record of author,
licence and source per file: [asset rights manifest](../../pattern-library/asset-rights-manifest.md).

## Accepting contributions

A contributor keeps the copyright to their part. You need to know that you may publish it.

| Way | What the contributor does | What you get | Cost |
|---|---|---|---|
| Inbound = outbound | Nothing extra. The contribution comes in under the licence the project goes out with. [GitHub's terms](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#6-contributions-under-repository-license) say so for every repository with a licence notice | The right to publish it under that licence | None |
| Sign-off with the [DCO](https://developercertificate.org/) | Adds `Signed-off-by` to each commit (`git commit -s`) and so certifies the right to submit it | The same, and a record of where the work came from | A check, and reminders to newcomers |
| Contributor licence agreement (CLA) | Accepts a separate contract | Whatever it says, often the right to relicense | A legal text, a record of signatures, and people who turn away |

**For a solo maintainer: inbound = outbound.** Write one sentence into `CONTRIBUTING.md`, so that it
also holds outside GitHub:

> By contributing you agree that your contribution is published under the licence of the files it
> changes, and you confirm that you have the right to do so.

Move to the DCO when contributions come from people at work, or when companies build on the project. A
CLA pays only if you plan to sell the same work under other terms. Without one, a later change of
licence, or a new linking permission, needs the yes of everyone whose work is still in the project.

## Earning money with an open project

Open does not mean free of charge. The GPL allows any price for a copy and a fee for support
([section 4](https://www.gnu.org/licenses/gpl-3.0.html#section4)), and CERN-OHL-S allows making and
selling products (sections 4 and 7.1). The simple model for hardware:

> **Build it yourself from the published files, or buy it made.**

People pay for a tested, assembled device, for a kit with all parts, for support, or for a special
version made for them. Others may sell it too. Share-alike means that their improvements come with
source, and the name policy keeps their product from passing as yours.

The licence is not the only rule for a seller. Product safety, radio approval, warranty and tax
apply to a sold device whatever its licence says.

## Checklist

1. Decide per part: share-alike or permissive.
2. List everything you did not make yourself, with its licence. Remove what you may not pass on.
3. Add `LICENSES/`, mark every file or folder, and run `reuse lint`.
4. Write any linking permission before the first contribution arrives.
5. Put a table of folder and licence into the README, and the sentence on contributions into
   `CONTRIBUTING.md`.
6. Add the name policy, and keep reserved art apart with a placeholder.
7. Put the source address on the board and into the device's documentation.
