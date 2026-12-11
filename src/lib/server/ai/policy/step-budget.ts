/**
 * Step-budget policy for a tool-mounted turn: the last step the budget allows runs tool-less.
 *
 * `stopWhen: isStepCount(n)` ends the loop after n steps whatever the model did on the nth —
 * a tool call there is executed and then the turn simply stops, with no answer behind it
 * (observed live: a third `search_catalog` after the answer text). Withholding the tools on
 * that step leaves the model exactly one thing to do: answer from what it has.
 */

/** Per-step override for `streamText({ prepareStep })`: no tools on the last allowed step. */
export function answerOnLastStep(maxSteps: number) {
	return ({ stepNumber }: { stepNumber: number }): { activeTools: never[] } | undefined =>
		stepNumber >= maxSteps - 1 ? { activeTools: [] } : undefined;
}
