import { error } from '@sveltejs/kit';

export const load = () => {
	error(404);
};

export const prerender = false;
