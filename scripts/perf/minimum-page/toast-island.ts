import { mount } from 'svelte';
import ToastIsland from './ToastIsland.svelte';

document.querySelector('.toast-region')?.remove();
const target = document.querySelector('.demo-section')?.parentElement;
if (!target) throw new Error('The toast page has no demo section to take over.');
target.replaceChildren();
mount(ToastIsland, { target });
