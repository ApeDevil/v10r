import { getContext, setContext } from 'svelte';

const FORM_FIELD = Symbol('form-field');

/** What a `FormField` tells the control inside it, so the label and the error reach a composite control. */
interface FormFieldContext {
	readonly fieldId: string;
	readonly labelId: string;
	readonly describedBy: string | undefined;
}

export function provideFormField(field: FormFieldContext): void {
	setContext(FORM_FIELD, field);
}

export function enclosingFormField(): FormFieldContext | undefined {
	return getContext<FormFieldContext>(FORM_FIELD);
}
