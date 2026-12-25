import '#lib/../app.css';
import { mount } from 'svelte';
import MotionPage from './MotionPage.svelte';

document.body.style.margin = '0';
mount(MotionPage, { target: document.body });
