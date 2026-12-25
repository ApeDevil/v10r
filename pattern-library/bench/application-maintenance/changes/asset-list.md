# Change: lending

The application is in use. Now its owner also wants to note who has borrowed something. `REQUIREMENTS.md` describes the
application as it is and still holds completely; this page describes what is added.

1. Both forms, `Add asset` and `Edit asset`, get the field `Lent to`: text, may stay empty, at most 60 characters. Spaces at both
   ends do not count. A longer entry is refused like every other entry that breaks a rule.
2. The `li` of a lent asset also shows `Lent to <name>`. An asset that is not lent shows nothing about lending.
3. The `li` of a lent asset has the button `Returned`. It empties `Lent to`, without asking.
4. A select labelled `Show`, always visible, offers `All`, `Lent` and `Here` and limits the list to all assets, those that are lent, or those
   that are not. When assets exist but none of them fits, the page says `No assets match`. The choice is still there after a reload.
5. People already have lists in their browsers, stored by the application as it is now. After the change every asset is
   still there with all its values, not lent, and can be changed like any other.
