---
description: "Three steps to a safe account without email, played like a small game that never pushes."
---

# Account setup

The account page offers three finds that make an account safe without email: a passkey, recovery
codes and one channel that alerts reach. A ring fills, and the raptor gets its sunglasses when all
three are there. The showcase `/showcases/account-setup` plays the same on a pretend account.

## Progress is what the account has

`accountSetup()` (`src/lib/account-setup/account-setup.ts`) derives the steps from the account each
time. No progress is stored, so a removed passkey, a used-up last code or a blocked bot opens its
step again.

| Step | Done while |
|---|---|
| Passkey | the account holds one; left out where the site offers none |
| Recovery codes | one unused code is left |
| Channel | the service of one linked channel **accepted** a message |

Two facts are stored, because nothing else holds them:

- `reached_at` on the Telegram and Discord link. Delivery rows expire, so the link itself remembers
  that a message was accepted. Push has `last_used_at` for the same.
- `account_setup_dismissed_at` in the preferences, so that an invitation turned down on one device
  does not come back on another.

## The test message

`sendChannelTest()` runs right after linking, shows what a real alert looks like and says what an
alert never does: carry a link or ask for a code. It waits for the answer instead of using the
outbox, because the person is looking at the page that reports it.

| Answer | The step says | What helps |
|---|---|---|
| accepted | done | — |
| refused (403, Discord 50007 or 50278) | message did not arrive | unblock the bot, or join the server; then send again |
| none | message on its way | send again |

Accepted is not read: no service here confirms that a person saw the message. Ten tests an hour per
person, each on a press.

## Discord needs a shared server

A bot can write only to people who share a server with it, and only if they allow direct messages
from its members. So the page offers the server's invitation first and linking second. Without
`DISCORD_INVITE_URL` Discord is not offered here at all. The bot could add people to the server
itself (`guilds.join`); it does not, because that asks for more than linking needs.

## An invitation, not a demand

The card can be hidden with one press and brought back with another, blocks nothing, and has no
countdown, streak, badge count or reminder. The ring is decoration: the text beside it says the same.
With reduced motion nothing moves.

## Taking it to another project

Take the derivation, the test message and the order of the texts (why, what happens next, what we
never do). Bring your own artwork and channels. It fits badly where setup is mandatory, because a
step that must be done is a form and not a game. Densho, DISPERSAL and LYNXware can take it as it
is; none has yet.

## Not tried here

Real Telegram and Discord accounts, a real phone's push service and people who are new to it.
