import '../../../src/app.css';
import { mount } from 'svelte';
import DrawingPage from './DrawingPage.svelte';

document.body.style.margin = '0';
mount(DrawingPage, { target: document.body });
