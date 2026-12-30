import type { SheetFunctionName } from '#lib/desk/formula.ts';
import * as m from '#lib/paraglide/messages.js';

interface FunctionHelp {
	example: string;
	what: () => string;
}

/** How each function is written, in the stored form, and what it gives. */
export const FUNCTION_HELP: Record<SheetFunctionName, FunctionHelp> = {
	SUM: { example: '=SUM(A1:A9)', what: m.workspace_sheet_fn_sum },
	AVERAGE: { example: '=AVERAGE(A1:A9)', what: m.workspace_sheet_fn_average },
	MEDIAN: { example: '=MEDIAN(A1:A9)', what: m.workspace_sheet_fn_median },
	MIN: { example: '=MIN(A1:A9)', what: m.workspace_sheet_fn_min },
	MAX: { example: '=MAX(A1:A9)', what: m.workspace_sheet_fn_max },
	COUNT: { example: '=COUNT(A1:A9)', what: m.workspace_sheet_fn_count },
	COUNTA: { example: '=COUNTA(A1:A9)', what: m.workspace_sheet_fn_counta },
	COUNTIF: { example: '=COUNTIF(A1:A9,">10")', what: m.workspace_sheet_fn_countif },
	SUMIF: { example: '=SUMIF(A1:A9,"rent",B1:B9)', what: m.workspace_sheet_fn_sumif },
	IF: { example: '=IF(A1>10,"yes","no")', what: m.workspace_sheet_fn_if },
	AND: { example: '=AND(A1>0,B1>0)', what: m.workspace_sheet_fn_and },
	OR: { example: '=OR(A1>0,B1>0)', what: m.workspace_sheet_fn_or },
	VLOOKUP: { example: '=VLOOKUP("rent",A1:B9,2,FALSE)', what: m.workspace_sheet_fn_vlookup },
	ROUND: { example: '=ROUND(A1,2)', what: m.workspace_sheet_fn_round },
	ABS: { example: '=ABS(A1)', what: m.workspace_sheet_fn_abs },
	TODAY: { example: '=TODAY()', what: m.workspace_sheet_fn_today },
};
