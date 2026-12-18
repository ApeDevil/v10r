# Explain a process with animation

A process that is clear to the people who run it is often a mystery to everyone else. Slides with
boxes and arrows help a little; watching the thing move through the process helps a lot. An AI
assistant such as GitHub Copilot can build that animation for you, but asked from scratch it
usually builds a small website: it wants a server, downloads code from the internet, and stops
working when you copy it to another computer.

This tutorial avoids all of that. You start from a **prepared template in an ordinary folder**. You
describe the process in plain words, Copilot edits one file, and you look at the result by
double-clicking `preview.html`. No installation, no command line, no internet for the preview, no
hosting. The same folder gives you a step-by-step presentation, an interactive 3D view to explore,
and a video for PowerPoint.

The running example is fictional: how one pallet moves through a warehouse, from receiving through
storage and picking to dispatch.

**[Download the example folder](/workflows/animated-explanations/starter-en.zip)** to follow
along: the brief as `README.md`, the facts in `input/`, the prepared template, a finished example
to compare with in `reference/`, and the prompts from this page in `prompts.md`. Unpack it
(right-click, **Extract All**).

## What you need

- A current browser: Edge, Chrome, Firefox or Safari.
- An editor with GitHub Copilot that your company allows, for example Visual Studio Code with
  Copilot Chat. Open the folder in it (**File → Open Folder**) and use the chat in a mode that may
  edit files. Nothing else to install.
- About an hour for the first explanation. The next one, from the same folder, takes much less.

The ideas behind the folder (a brief in `README.md`, read-only sources in `input/`, results in
`output/`) come from [Set up a folder for AI work](/workflows/ai-project-folder).

## 1. Unpack and look at the preview

```text
Warehouse explainer/
  README.md               the brief: read this first
  preview.html            double-click to see the explanation
  prompts.md              the prompts from this page
  input/
    warehouse-facts.md    the only source of facts and numbers
  explainer/
    content.js            what the explanation says: the file Copilot edits
    look.css              colours, fonts, sizes
    engine/               the prepared template: leave it alone
  assets/                 icons, all local
  reference/              a finished example to compare with
  output/                 videos and checks go here
```

Double-click `preview.html`. It opens in your browser and shows a placeholder: three stations
called *Start*, *Middle* and *End*, a caption, and buttons. Press **Next** a few times, then
**Play**. Switch between **Process** and **Space**. This is the template working before you have
changed anything, and it already works with the network switched off.

If the browser asks which program to use, pick your normal browser. If the **Space** view says it
is not available, your browser has 3D graphics switched off; the process view still works, and
your IT can tell you whether hardware acceleration is allowed.

## 2. Read the brief

`README.md` is the brief. Most of it is about the audience and the message, not about animation:

```markdown
## Audience and purpose
New colleagues in the office who have never been in the warehouse. Five minutes on a
projector, then as a video in the onboarding deck.

## Key message (one sentence)
A pallet goes through four stations, receiving, storage, picking and dispatch, and because
every carton is scanned at each one, nobody has to search for anything.

## Rules
- Stations in this order: receiving, storage, picking, dispatch.
- Station labels at most 18 characters, so they stay readable on a projector.
- Step texts at most 25 words. Every step stays long enough to read.
- Every number comes from input/warehouse-facts.md.
- Nothing from the internet: no web fonts, no links, no libraries from elsewhere.
```

The last rule matters more than it looks. Copilot has seen thousands of web pages that load
libraries from the internet, and will do the same unless told not to. The template already
contains everything it needs, including the 3D library.

For your own process, write the key message first. If you cannot say in one sentence what people
should understand after watching, no animation will find it for you.

## 3. Let Copilot fill the template

In the Copilot chat, with the folder open:

> Read README.md and input/warehouse-facts.md. Rewrite explainer/content.js for this
> explanation: the four stations with short labels and fitting icons from assets/, and 8 to 10
> steps that tell how one pallet goes from receiving to dispatch. Keep the structure of the file.
> Change no other file.

Copilot proposes changes to `content.js`. Accept them, save, and reload the browser (**F5**).

**What you should see:** four stations, *Receiving → Storage → Picking → Dispatch*, each with an
icon; about eight steps such as "A truck delivers 12 pallets at dock 2" and "The picker scans every
item into the parcel"; the pallet moving from station to station when you press **Next**. In the
**Space** view, a small hall with a truck at receiving, racks in storage, a table at picking and a
truck at dispatch.

`content.js` itself is a readable list, not code you have to understand:

```js
stations: [
	{ id: 'receiving', label: 'Receiving', icon: 'assets/truck.svg', look: 'dock' },
	{ id: 'storage', label: 'Storage', icon: 'assets/shelf.svg', look: 'racks' },
	...
],
steps: [
	{ station: 'receiving', title: 'A truck delivers 12 pallets at dock 2',
	  text: 'Trucks arrive between 07:00 and 10:00. ...', seconds: 8 },
	...
]
```

If your result looks very different, compare it with `reference/content-warehouse.js`, the
finished example. If the preview shows a red box saying `content.js` has a mistake, ask Copilot
exactly what the box says; it is usually a missing comma.

If Copilot offers to install something, start a server or "set up a project", say no: "Don't
install anything. The preview must keep working by double-clicking preview.html."

## 4. Check it

Press **Check** in the preview. It tests what is easy to get wrong and tedious to check by eye:

| Check | It catches |
|---|---|
| Every step names a station that exists | A step pointing at a station that was renamed |
| The steps follow the order receiving → storage → picking → dispatch | A pallet that goes back to receiving after picking |
| Process view: every label fits its box | "Goods receiving and quality inspection" on a projector |
| Labels are at least 12 px high in this window | A window too small to read from the back of the room |
| Space view: the current label is visible and not covered | A label cut off at the edge or hidden behind another |
| Every step stays long enough to read and to move | 40 words in 5 seconds; a truck still driving at the next step |
| Everything loaded came from this folder | A logo or font from a web address |
| Every icon loads | An icon that was named but never put in `assets/` |

**What you should see:** a list of green ticks. If anything is red, paste the red lines into the
chat: "The Check button in preview.html reports these problems: … Fix them in explainer/content.js
only."

Then check what no button can check, including a computer without internet:

- **Facts:** pick three numbers on the screen and find them in `input/warehouse-facts.md`.
- **Story:** read only the step titles, one after the other. They should tell the whole story.
- **Distance:** stand three metres from the screen, or zoom the browser to 50%. Can you still read
  the labels and the caption?
- **Offline:** switch off Wi-Fi, close the browser, and open `preview.html` again. Everything must
  still appear.

Ask Copilot to write the results to `output/<date>/checks.md`, so the next person knows what was
checked.

## 5. Revise in plain words

The point of the folder is that you change the explanation by saying what you want, not by editing
code. Suppose the audience changes:

> The audience changed: these are seasonal workers on their first day in the warehouse. Rewrite
> the step texts from their point of view, at most 20 words each, and add a last step that says
> who they ask when something is unclear (the shift lead at the dispatch desk). Keep stations,
> order and numbers.

**What you should see:** the same four stations and the same pallet route; shorter texts that
speak to the reader ("You scan the place label to confirm"); one more step at *Dispatch*. Press
**Check** again: the order and the reading time are checked once more, because a revision is
exactly when they break.

One change per prompt works better than five at once. If a revision goes wrong, ask Copilot to undo
it, or use **Undo** in the editor: everything is in one file, so nothing else is affected.

## 6. Two kinds of picture: process and space

The template draws the same content twice, in two techniques that are good at different things.

**The process view is SVG and CSS.** SVG is a drawing made of shapes (rectangles, lines, text)
that stays sharp at any size; CSS decides its colours and how things move. The stations are
rectangles, the arrows are lines, and the pallet token slides from one station to the next because
`look.css` says `transition: transform var(--move-time)`. This is the right picture for most
processes: a sequence, decisions, handovers. It is light, prints well, and reads well on any screen.

To change how it looks, ask for it in words:

> In explainer/look.css: make the active station's border orange and the arrows between stations
> thicker. Keep everything else.

**What you should see:** the current station framed in orange, heavier arrows, nothing else
changed.

**The space view is Three.js**, a widely used library for 3D in the browser, included in
`explainer/engine/` so it works offline. It is worth it when **where** things happen matters: walking
distances, heights, which dock is next to which. In the warehouse, the 3D view shows why storage
sits between receiving and picking, and how high the racks are. Each step plays a movement: the truck
backs in, the forklift lifts the pallet into its rack place, the parcel goes onto the truck. The
camera follows, and the routes stay on the floor. A step's optional `action` (`unload`, `store`,
`pack`, `depart`, …) picks its movement. Drag to look around, use the mouse wheel to zoom; **Reset
view** brings the camera back. With reduced motion turned on in Windows, each step jumps to its end.

To match the real hall:

> In the space view, place the stations in a U, like our hall: receiving front left, storage at
> the back, picking front right, dispatch next to receiving. Use the place setting of each station
> in explainer/content.js.

**What you should see:** the four zones arranged in a U, the pallet taking the longer way round.
Copilot only adds a `place: [x, z]` to each station; the engine does the rest. Longer routes take
longer, so **Check** may ask for more seconds on some steps: prompt 2 fixes that.

When depth adds nothing, a sequence of steps, an approval chain, a timeline, stay with the process
view. A 3D view of a flat process is slower to read, not clearer.

## 7. Present it

| To | Press |
|---|---|
| Go forward or back | **→** / **←**, or Space, or a presenter clicker (Page Down / Page Up) |
| Play or pause the steps automatically | **P**, or the Play button |
| Switch between process and space | **1** / **2** |
| Full screen | **F** |
| Hide all buttons (recording mode) | **R**; **Esc** shows them again |
| Run the checks | **C** |
| Bring the 3D camera back | **0**, or Reset view |

Each step's `seconds` in `content.js` sets how long autoplay waits. In a live presentation you will
usually click through yourself and switch to the space view when someone asks "where exactly is
that?".

## 8. Save a video for PowerPoint

A video and the interactive preview are two different things, and it is worth keeping both:

| | Interactive preview | Video |
|---|---|---|
| What it is | `preview.html`, opened in a browser | An `.mp4` file, a fixed recording |
| During the talk | You click, pause, rotate the 3D view, answer questions | It plays the same way every time |
| Inside PowerPoint | No, open it next to the deck | Yes, **Insert → Video → This Device** |
| For people who were not there | They need the folder | They need only the deck |

**Route A: the Record video button** (Chrome and Edge). Press **Record video**. The browser asks
what to share; choose this tab. The preview hides its buttons, starts at step 1, plays every step
and stops by itself after the last one. The video is saved as `warehouse-explainer.mp4` in your
Downloads folder. Move it to `output/<date>/` in the job folder, then insert it in PowerPoint. The
recording shows whichever view was open, so switch to the one you want first. Other browsers may
not offer this button or may save a `.webm` file, which PowerPoint may not play; then use route B.

**Route B: your computer's own screen recording.** It works with any browser:

- **Windows 11:** open the Snipping Tool, choose **Record**, select the browser window, start
  autoplay with **P**, stop the recording at the end, and save it as MP4.
- **PowerPoint (Windows):** **Insert → Screen Recording** records straight into a slide; right-click
  the video and choose **Save Media as** to keep a copy in `output/`.
- **Mac:** press **Shift+Command+5**, record the window, and stop from the menu bar.

Press **R** before recording to hide the buttons. Either way, play the video once from beginning to
end before it goes into the deck.

## Copilot, your data and the network

Two different things happen in this tutorial, and they have different rules:

- **Viewing** the explanation needs no network. `preview.html` reads only files in its own folder;
  the **Check** button confirms that everything it loaded came from that folder. You can present it on a
  laptop with Wi-Fi off.
- **Writing** it with Copilot needs a Copilot licence, a sign-in and a network connection. Copilot
  sends your prompt and parts of the open files and folder to the service to answer. That is why
  the example uses fictional data, and why you should follow your company's rules about what may
  go into an AI tool: no customer names, no personal data, no figures that are confidential, unless
  your company has approved Copilot for exactly that.

If you are not sure what is allowed, build the explanation with invented names and numbers first,
and put the real ones in yourself, by hand, in `content.js`.

## Next time

Copy the folder, replace the facts in `input/`, update the audience, key message and rules in
`README.md`, and start again at step 3. The template, the checks and the way of presenting and
recording stay the same, whether the process is a warehouse, an order approval or a support ticket.

## When to skip the folder

A process with three steps for your own team does not need an animation; a sentence or a simple
diagram is faster. The folder pays off when the same process has to be explained again and again,
to people who have never seen it, or when where things happen is part of the explanation.
