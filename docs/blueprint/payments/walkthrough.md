# Payment Walkthrough

The public showcase `/showcases/payment-walkthrough` teaches how a one-time €10 contribution moves
between five parties: visitor, browser, server, hosted checkout and database. It is a browser
simulation with fictional data. It has no card form, no payment provider, no endpoint, no
storage and no request after the page has loaded; reloading forgets everything.

## What it teaches

| Scenario | The lesson |
|---|---|
| Success | The return address proves nothing. The contribution counts once the provider's signed event is verified and recorded. |
| Decline | A refused card leaves the attempt open; the checkout's expiry settles it with no credit. |
| Cancel | Leaving the checkout is no payment result either. |
| Retry | A resent request with the same key returns the same attempt. Trying again after a decline is a new attempt with a new key. |
| Duplicate notification | A repeated event id changes nothing; a different event for a paid attempt changes nothing either. One attempt earns at most one credit. |

Each step names who sends what to whom, what the receiver learns, and how the simulated payment
state changes. Steps that stand for a check carry two notes: what the page simulates, and what a
real integration does to earn the assurance.

## How it is built

- The scripts and their words are produced in the build for one locale
  (`#lib/server/showcases/payment-walkthrough/`) and travel as page data; the page only moves
  a step index. The page is prerendered.
- The simulated state follows the payment core's rules (`#lib/server/payments/`): an attempt
  binds 1000 cents EUR, an event id is recorded once, a paid attempt is never paid again. The
  showcase does not import the core at run time; its test compares every scripted event with
  `decideProviderEvent`.
- The browser spec asserts that stepping through every scenario sends no request.

The private development simulator and the Stripe Sandbox pieces of the payments program are
separate and untouched by this page.
