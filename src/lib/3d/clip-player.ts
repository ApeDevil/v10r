import { AnimationClip, AnimationMixer, type Object3D } from 'three';

export interface ClipPlayer {
	/** Plays the named clip alone. False when there is none, and then nothing plays. */
	play(name: string): boolean;
	update(delta: number): void;
	/** Actions the mixer holds: at most one a clip, however often clips are switched. */
	readonly heldActions: number;
}

interface ClipPlayerOptions {
	/** Morph targets are set by someone else (the customizer): clips must not move them. */
	keepMorphs?: boolean;
}

const movesMorphs = (track: { name: string }) => track.name.includes('morphTargetInfluences');

export function createClipPlayer(
	root: Object3D,
	clips: AnimationClip[],
	{ keepMorphs = false }: ClipPlayerOptions = {},
): ClipPlayer {
	const mixer = new AnimationMixer(root);
	const playable = keepMorphs
		? clips.map(
				(clip) =>
					new AnimationClip(
						clip.name,
						clip.duration,
						clip.tracks.filter((t) => !movesMorphs(t)),
					),
			)
		: clips;
	return {
		play(name) {
			mixer.stopAllAction();
			const clip = playable.find((candidate) => candidate.name === name);
			if (clip) mixer.clipAction(clip).play();
			return clip !== undefined;
		},
		update: (delta) => void mixer.update(delta),
		get heldActions() {
			return (mixer as unknown as { stats: { actions: { total: number } } }).stats.actions.total;
		},
	};
}
