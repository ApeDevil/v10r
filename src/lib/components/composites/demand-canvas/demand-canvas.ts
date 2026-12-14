import type { Canvas } from '@threlte/core';
import type { ComponentProps } from 'svelte';

export type DemandCanvasProps = Omit<ComponentProps<typeof Canvas>, 'createRenderer'>;
