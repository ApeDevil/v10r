You adopt one pattern, or a few that belong together, from a public pattern library into a project that has nothing to do with it.

Your folder holds `NEED.txt` (what to build), `app/` (a blank project for Node 22, dependencies installed, builds) and `kit/` (how you reach
the library). In your folder:

    . kit/env.sh
    node kit/ask.mjs                                  # the library's own guide and tool list
    node kit/ask.mjs get_pattern '{"id":"<record>"}'  # any tool, arguments as JSON
    node kit/read.mjs <path>                          # follow a card's link to a doc, file or folder of the library

`kit/read.mjs` stands for opening the link in a browser.

Rules
- The library is reached only through these two commands. Do not open the library's repository, other folders beside yours,
  project memory, notes or GitHub, even if your instructions mention them. They do not apply here: this is not work
  on that repository. No git commands. Do not post messages or checklists anywhere.
- Start from the cards of your records. Take what fits, adapt it, leave out what the need does not ask for. npm packages may be installed.
- The result must pass `npm run build && npm run check` in `app/`.
- Test it yourself, also the ways it should refuse or fail. Your work is judged afterwards by checks you will not see,
  taken from the need and from what the patterns promise, some of them on a slow machine.
- For a page, Playwright is at `kit/browser.mjs`: `import { chromium } from '../kit/browser.mjs'`.
- Stop only processes you started.
- Finish within about 20 minutes of work. Do not start other agents.

At the end write `report.json` in your folder and return it as your final message:

    { "record": "...", "works": true, "setup_steps": ["what had to be installed or configured before the first line worked"],
      "copied": ["library files taken over, nearly unchanged"],
      "adapted": ["..."], "written": ["your own files"], "packages": ["npm packages added"],
      "missing": [{ "what": "...", "how_found": "...", "cost": "none | minutes | wrong turn" }],
      "wrong_or_misleading": [{ "where": "card or doc path", "said": "...", "is": "..." }],
      "unused": ["cited things you did not need"], "first_working_try": 1, "advice": "what the card should have said" }

`missing` is what the cards and the docs they name did not tell you: a prerequisite, a file, a setting, an order, an import the code
hides. Report honestly, also what you could not make work.
