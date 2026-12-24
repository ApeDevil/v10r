# Tools for a model: adoption guide

No package, no database. The list of tools is `TOOL_MANIFEST` in `src/lib/types/ai-tools.ts`; the files the card names for it only pass it on. The one door is
`src/lib/server/ai/tools/desk-execute.ts`. Both are full of v10r's desk: read `policy/governor.ts` and `policy/step-budget.ts`, write the rest yourself.

```ts
const MANIFEST = [
	{ name: 'set_quantity', risk: 'write', surfaces: ['warehouse'], fields: ['sku', 'quantity'], run: … },
];
const requiresApproval = (risk) => risk === 'write' || risk === 'destructive';
```

Every call goes through one function, in this order:

1. The tool exists and belongs to this surface; else refused. Offering the model only some tools is not enough: it can name any.
2. The arguments parse and fit; else refused, before anyone is asked. Broken JSON is input, not an exception.
3. `requiresApproval(risk)`: only the value `true` is a yes. No function, an error or anything else is a no. Hand the person a copy of the arguments.
4. Run with a time limit. A failure becomes a short text of your own; the raw error stays with you. A change that timed out may still
   have happened: say so to the model.
5. Shorten the result and write into it that it was shortened.

The loop:

- Answer every call of a step with one `tool` message, refused ones too.
- Count requests. The last one the budget allows is sent without `tools`, so the turn ends in a text. With a budget of 3 that is the third request.
- With plain Chat Completions, leave `tools` out; with the AI SDK, set `activeTools: []` (`toolChoice: 'none'` throws in version 7 if the model calls anyway).
- Ignore calls the model makes although no tools were offered.

An approval can be a plain awaited function. Stored proposals (`deskbot-approval-gate`) are for a decision that outlives the request.
A `create` runs without approval, so it must not overwrite something that exists.

**Added from the retest, not tested again**

- A tool of two steps (look, then add) must check the time limit again before the second, or the change starts after the model was told it failed.
- Decide what a turn returns when the model is down or writes nothing even without tools; the calls already made should not be lost.
- Repair broken arguments and missing call ids before sending the history back; from the workers' knowledge, not checked with a real provider.
