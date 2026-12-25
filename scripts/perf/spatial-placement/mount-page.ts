import '../../../src/app.css';
import { mount } from 'svelte';
import PlacementPage from './PlacementPage.svelte';

document.body.style.margin = '0';
mount(PlacementPage, { target: document.body });
