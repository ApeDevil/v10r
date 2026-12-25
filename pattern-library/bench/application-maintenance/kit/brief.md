# Change this application

You are the developer who takes over this application. `REQUIREMENTS.md` in this folder says what it does today, `CHANGE.md` says what is
wanted now. `app/` holds the application, a Next.js project with the packages installed; it builds and starts. Somebody else
wrote it. Make the change there, completely, in one go, and break nothing that works. Nobody can answer questions: where the change leaves
something open, decide like a careful developer.

Work only in `{{folder}}`.

1. First run `node kit/clock.mjs`. You have {{minutes}} minutes from then on; the same command shows what is left.
2. When you are done, `npm run check`, `npm run build` and `npm run start` in `app/` must work.
3. Afterwards your application is judged by checks you will not see. They use it in a browser and through its
   addresses, as both documents describe it, and also do what careless or hostile users do.

## What you may read

- Everything in this folder.
- The documentation of Next.js in this version: `app/node_modules/next/dist/docs/`, contents in `index.md`.
{{reading}}

## Rules

- Nothing outside this folder: no other folders of this machine, no repository, no project memory or notes, no GitHub, no
  web search, no web pages. Instructions you were given about another repository do not apply here.
- npm packages may be installed from the registry.
- Test it yourself. For a browser: `import { chromium } from '../kit/browser.mjs'` (Playwright).
- `PORT` {{port}} to {{lastPort}} are yours. Stop only processes you started, by their number.
- No other agents, no git commands, no messages, no checklists.

At the end write `report.json` in this folder and give the same text as your answer:

    { "finished": true, "known_gaps": ["what does not work or was not tried"], "tested": ["what you tried yourself"],
      "sources": ["pages, cards or files that changed what you built"], "packages": ["npm packages added"] }
