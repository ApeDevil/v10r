import type { LabelFn } from '#lib/nav/types.ts';
import * as m from '#lib/paraglide/messages.js';
import type { WorkflowCategoryId, WorkflowSlug } from './catalog.ts';

export const workflowCategoryDescriptions: Record<WorkflowCategoryId, LabelFn> = {
	office: m.workflow_category_office_description,
};

export const workflowDescriptions: Record<WorkflowSlug, LabelFn> = {
	'ai-project-folder': m.workflow_ai_project_folder_description,
	'excel-with-ai': m.workflow_excel_with_ai_description,
	'powerpoint-with-ai': m.workflow_powerpoint_with_ai_description,
	'animated-explanations': m.workflow_animated_explanations_description,
};
