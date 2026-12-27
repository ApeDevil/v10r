import type { StorageAnswer } from './storage.ts';

export function accepted<T>(answer: StorageAnswer<T>): T {
	if (answer.status !== 'done') throw new Error(`refused: ${answer.reason}`);
	return answer.value;
}

export const refusalOf = (answer: StorageAnswer<unknown>) => (answer.status === 'refused' ? answer.reason : 'done');
