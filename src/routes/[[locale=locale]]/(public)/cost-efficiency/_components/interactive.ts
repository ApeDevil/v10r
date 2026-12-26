/**
 * The interactive parts of `/cost-efficiency`, loaded by the page in the browser only, as one chunk: the page's
 * file keeps its static text, and the route table every page downloads names one lazy chunk, not two.
 */
export { default as AmplificationExamples } from './AmplificationExamples.svelte';
export { default as CostLab } from './CostLab.svelte';
