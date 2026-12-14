<script lang="ts">
import { T, useTask } from '@threlte/core';
import { OrbitControls, useGltf } from '@threlte/extras';
import { AnimationMixer, type PerspectiveCamera, Vector3 } from 'three';
import { THRELTE_MAKE_DEFAULT } from '#lib/utils/threlte-workarounds.ts';

interface Props {
	path: string;
	scale?: number;
	cameraPosition: [number, number, number];
	cameraTarget: [number, number, number];
	cameraFov?: number;
	lightPosition: [number, number, number];
	lightIntensity?: number;
	ambientIntensity?: number;
	autoRotate?: boolean;
	controlsEnabled?: boolean;
	defaultAnimation?: string;
	onloaded?: () => void;
}

let {
	path,
	scale = 1,
	cameraPosition,
	cameraTarget,
	cameraFov = 50,
	lightPosition,
	lightIntensity = 1,
	ambientIntensity = 0.5,
	autoRotate = false,
	controlsEnabled = false,
	defaultAnimation,
	onloaded,
}: Props = $props();

// svelte-ignore state_referenced_locally
const gltf = useGltf(path);

let rotation = $state(0);
let mixer: AnimationMixer | undefined;

const clipTask = useTask(
	(delta) => {
		mixer?.update(delta);
	},
	{ autoStart: false },
);

let notified = false;

const rotationTask = useTask(
	(delta) => {
		rotation += delta * 0.5;
	},
	{ autoStart: false },
);

$effect(() => {
	if (autoRotate) rotationTask.start();
	else rotationTask.stop();
});

$effect(() => {
	if ($gltf && !notified) {
		notified = true;
		onloaded?.();
	}
});

$effect(() => {
	const data = $gltf;
	if (!data || !defaultAnimation) return;
	mixer = new AnimationMixer(data.scene);
	const clip = data.animations.find((c) => c.name === defaultAnimation);
	if (!clip) return;
	mixer.clipAction(clip).play();
	clipTask.start();
});
</script>

<T.PerspectiveCamera
	makeDefault={THRELTE_MAKE_DEFAULT}
	position={cameraPosition}
	fov={cameraFov}
	near={0.1}
	far={2000}
	oncreate={(ref: PerspectiveCamera) => {
		const [x, y, z] = cameraTarget;
		ref.lookAt(new Vector3(x, y, z));
	}}
>
	{#if controlsEnabled}
		<OrbitControls
			target={cameraTarget}
			enableZoom={true}
			enablePan={true}
		/>
	{/if}
</T.PerspectiveCamera>

<T.DirectionalLight position={lightPosition} intensity={lightIntensity} />
<T.AmbientLight intensity={ambientIntensity} />

{#if $gltf}
	<T.Group rotation.y={rotation}>
		<T is={$gltf.scene} {scale} />
	</T.Group>
{/if}
