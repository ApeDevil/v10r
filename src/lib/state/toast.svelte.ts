import { getContext, setContext, untrack } from 'svelte';

type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastAction {
	label: string;
	onclick: () => void;
}

export interface Toast {
	id: string;
	type: ToastType;
	message: string;
	duration: number;
	action?: ToastAction;
}

export interface ToastOptions {
	type?: ToastType;
	message: string;
	/** Milliseconds on screen; 0 = persistent until dismissed. */
	duration?: number;
	action?: ToastAction;
}

const TOAST_CTX = Symbol('toast');

export function createToastState() {
	let toasts = $state<Toast[]>([]);
	const timers = new Map<string, ReturnType<typeof setTimeout>>();

	function add(type: ToastType, message: string, duration = 5000, action?: ToastAction) {
		const id = crypto.randomUUID();
		untrack(() => toasts.push({ id, type, message, duration, action }));
		return id;
	}

	function hold(id: string) {
		clearTimeout(timers.get(id));
		timers.delete(id);
	}

	function countDown(id: string) {
		hold(id);
		const duration = untrack(() => toasts.find((t) => t.id === id)?.duration);
		if (duration)
			timers.set(
				id,
				setTimeout(() => remove(id), duration),
			);
	}

	function remove(id: string) {
		hold(id);
		toasts = toasts.filter((t) => t.id !== id);
	}

	return {
		get items() {
			return toasts;
		},
		success: (msg: string, duration?: number) => add('success', msg, duration),
		error: (msg: string, duration?: number) => add('error', msg, duration),
		warning: (msg: string, duration?: number) => add('warning', msg, duration),
		info: (msg: string, duration?: number) => add('info', msg, duration),
		/** Full-control variant — supports persistent toasts with an action button. */
		show: ({ type = 'info', message, duration = 5000, action }: ToastOptions) => add(type, message, duration, action),
		remove,
		/** Start (or restart) the time a toast stays; its renderer calls it once the toast is on screen. */
		countDown,
		/** Stop the clock while the reader is on the toast. */
		hold,
	};
}

/**
 * Call this in root layout.
 */
export function setToastContext() {
	const toast = createToastState();
	setContext(TOAST_CTX, toast);
	return toast;
}

export function getToast() {
	return getContext<ReturnType<typeof createToastState>>(TOAST_CTX);
}
