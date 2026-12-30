import type { CellNotation } from '#lib/desk/cell-notation.ts';
import type { FormulaProblem } from '#lib/desk/formula.ts';
import * as m from '#lib/paraglide/messages.js';

export function formulaProblemText({ reason, about = '', origin }: FormulaProblem, notation: CellNotation): string {
	if (origin) return m.workspace_sheet_problem_origin({ cell: origin });
	switch (reason) {
		case 'unreadable':
			return m.workspace_sheet_problem_unreadable();
		case 'arguments':
			return m.workspace_sheet_problem_arguments({ name: notation.functionName(about) });
		case 'circle':
			return m.workspace_sheet_problem_circle();
		case 'lost-cell':
			return about ? m.workspace_sheet_problem_outside({ cell: about }) : m.workspace_sheet_problem_lost_cell();
		case 'unknown-function':
			return m.workspace_sheet_problem_function({ name: about });
		case 'not-a-number':
			return about ? m.workspace_sheet_problem_text_cell({ cell: about }) : m.workspace_sheet_problem_text();
		case 'divided-by-zero':
			return m.workspace_sheet_problem_zero();
		case 'no-numbers':
			return m.workspace_sheet_problem_no_numbers();
		case 'not-found':
			return m.workspace_sheet_problem_not_found({ text: about });
	}
}

const uncountedText = (count: number) =>
	count === 1 ? m.workspace_sheet_uncounted_one() : m.workspace_sheet_uncounted({ count });

/** Why a formula has no result, or what its result leaves out. */
export function remarkText(
	{ problem, uncounted }: { problem?: FormulaProblem; uncounted: number },
	notation: CellNotation,
): string | undefined {
	if (problem) return formulaProblemText(problem, notation);
	return uncounted > 0 ? uncountedText(uncounted) : undefined;
}
