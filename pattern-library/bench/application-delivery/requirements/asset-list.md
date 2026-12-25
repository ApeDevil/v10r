# Asset list

Build a page on which one person keeps a list of the things they own. It works without an account and without a
server that stores anything: the list lives in this browser and starts empty. Texts are in English.

## What it does

1. `/` has the heading `Assets` and a form labelled `Add asset`, always visible, with the fields `Name`, `Category`,
   `Quantity`, `Acquired` and `Notes` and the button `Add asset`.
2. The rules for the fields:
   - `Name`: needed, at most 80 characters. Spaces at both ends do not count. Two assets cannot have the same name;
     capital and small letters are the same.
   - `Category`: a select with `Equipment`, `Furniture` and `Vehicle`. One of them is preselected.
   - `Quantity`: needed, a whole number from 0 to 9999.
   - `Acquired`: a date input, may stay empty, not later than today.
   - `Notes`: a text area, may stay empty.
3. An entry that breaks a rule is refused, never shortened or corrected. Each wrong field gets
   `aria-invalid="true"` and a message that `aria-describedby` links to it. What was typed stays.
4. The assets stand in a list (`ul`) labelled `Asset list`, one `li` each, sorted by name without regard to capital
   letters. An `li` shows all values of its asset, the date as `YYYY-MM-DD`, and the buttons `Edit` and `Delete`.
   Without assets the page says `No assets yet`.
5. `Edit` opens a form labelled `Edit asset` with the same fields and the buttons `Save` and `Cancel`. The same rules
   hold. `Cancel` changes nothing.
6. `Delete` asks first, in a dialog with the buttons `Delete` and `Cancel`.
7. The list is still there after a reload.
8. If the browser refuses to store a change, for example because its storage is full, an element with `role="alert"`
   says so, and what was typed is not lost.
9. If the stored list is damaged, the page still opens and new assets can be added.
10. The page may be open in two tabs. An asset added in one tab does not remove an asset added in the other.

## What belongs to somebody else

The page `/about`, `seed.json` and the folder `tools/` stay as they are.
