# Prompts for the warehouse explainer

One prompt at a time, in this order. After each one, reload preview.html in the browser (F5).

## 1. Fill the template from the brief
Read README.md and input/warehouse-facts.md. Rewrite explainer/content.js for this
explanation: the four stations with short labels and fitting icons from assets/, and 8 to 10
steps that tell how one pallet goes from receiving to dispatch. Keep the structure of the file.
Change no other file.

## 2. Check it
Open preview.html and press Check. Then ask:
The Check button in preview.html reports these problems: <paste them>. Fix them in
explainer/content.js only.

## 3. Revise in plain words
The audience changed: these are seasonal workers on their first day in the warehouse. Rewrite
the step texts from their point of view, at most 20 words each, and add a last step that says who
they ask when something is unclear (the shift lead at the dispatch desk). Keep stations, order
and numbers.

## 4. Place the stations like the real hall
In the space view, place the stations in a U, like our hall: receiving front left, storage at
the back, picking front right, dispatch next to receiving. Use the place setting of each station
in explainer/content.js.

## 5. Change the look
In explainer/look.css: make the active station's border orange and the arrows between stations
thicker. Keep everything else.

## 6. Record what was checked
Write output/<date>/checks.md: the result of the Check button, and the manual checks from the
tutorial with their outcome.

## 7. Record decisions
Add the decisions we made today to the Decisions section of README.md.
