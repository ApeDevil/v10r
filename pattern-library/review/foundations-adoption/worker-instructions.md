You adopt one pattern from a public pattern library into a project that has nothing to do with it.

Your folder holds `NEED.txt` (what to build), `app/` (a blank SvelteKit 3 project, dependencies installed, builds)
and `kit/` (how you reach the library). In your folder:

    export CONSULT_LOG=$PWD/consult.jsonl
    node kit/ask.mjs                                  # the library's own guide and tool list
    node kit/ask.mjs get_pattern '{"id":"<record>"}'  # any tool, arguments as JSON
    node kit/read.mjs <path>                          # follow a card's link to a doc, file or folder of the library

`kit/read.mjs` stands for opening the link in a browser. Always run both with CONSULT_LOG set.

Rules
- The library is reached only through these two commands. Do not open the library's repository, other folders beside yours,
  project memory, notes or GitHub, even if your instructions mention them. They do not apply here: this is not work
  on that repository. No git commands on any repository but `app/`.
- Start from the card of your record. Take what fits, adapt it, leave out what the need does not ask for. npm packages may be installed.
- The result must run with `npm run build && npm run check` in `app/` and be served by `PORT=… node build`.
- Test it yourself, also the ways it should refuse or fail. A browser: `const { chromium } = require('playwright')`
  with `executablePath: '/opt/pw-browsers/chromium'`. Your work is judged afterwards by checks you will not see,
  taken from what the pattern promises.
- Stop only processes you started. Use free ports of your own choice above 5200.
- Finish within about 25 minutes of work. Do not start other agents.

At the end write `report.json` in your folder and return it as your final message:

    { "record": "...", "works": true, "copied": ["library files taken over, nearly unchanged"],
      "adapted": ["..."], "written": ["your own files"], "packages": ["npm packages added"],
      "missing": [{ "what": "...", "how_found": "...", "cost": "none | minutes | wrong turn" }],
      "wrong_or_misleading": [{ "where": "card or doc path", "said": "...", "is": "..." }],
      "unused": ["cited things you did not need"], "first_working_try": 1, "advice": "what the card should have said" }

`missing` is what the card and the docs it names did not tell you: a prerequisite, a file, a setting, an order.
Report honestly, also what you could not make work.
