# Warehouse explainer: how a pallet moves through the hall

Read this file first and follow it. Everything in this folder is fictional.

## Audience and purpose
New colleagues in the office (purchasing, customer service) who have never been in the
warehouse. Five minutes in their onboarding morning, on a projector, then as a video in the
onboarding deck. They should understand why an order placed at 15:00 still leaves the same day.

## Key message (one sentence)
A pallet goes through four stations, receiving, storage, picking and dispatch, and because every
carton is scanned at each one, nobody has to search for anything.

## Sources (input/)
- warehouse-facts.md: the only source for stations, times and numbers.

## What the explanation looks like
- Open preview.html in a browser to see it. It works without internet.
- explainer/content.js holds what the explanation says: stations, steps, words on the buttons.
  Change this file for the story.
- explainer/look.css holds colours, fonts and sizes. Change this file for the look.
- explainer/engine/ is the prepared template. Do not change it unless the brief asks for it.
- assets/ holds the icons. Use only files that are in this folder.

## Rules
- Stations in this order: receiving, storage, picking, dispatch.
- Station labels at most 18 characters, so they stay readable on a projector.
- Step titles are full sentences that say what happens ("A forklift puts the pallet into a rack").
- Step texts at most 25 words. Every step stays long enough to read: about 3 words per second.
- Every number comes from input/warehouse-facts.md.
- Nothing from the internet: no web fonts, no links, no libraries from elsewhere.
- Language: English.

## Result (output/)
- The finished explanation is this folder itself; preview.html shows it.
- output/<date>/warehouse-explainer.mp4: the video for the onboarding deck.
- output/<date>/checks.md: what was checked, and the result.

## Done when
- The Check button shows no problems.
- A colleague who has never been in the warehouse can retell the four stations after watching.

## Decisions
- (none yet)
