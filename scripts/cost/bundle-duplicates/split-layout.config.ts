import { mergeConfig } from 'vite';
import wired from '../../../vite.config.ts';
import { splitDocsLayout } from './split-docs-layout.ts';

export default mergeConfig(wired, { plugins: [splitDocsLayout()] });
