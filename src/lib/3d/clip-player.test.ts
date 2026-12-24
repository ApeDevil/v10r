import { AnimationClip, Mesh, NumberKeyframeTrack } from 'three';
import { describe, expect, it } from 'vitest';
import { createClipPlayer } from './clip-player';

function robot() {
	const root = new Mesh();
	root.morphTargetDictionary = { smile: 0 };
	root.morphTargetInfluences = [0.25];
	const clip = (name: string, to: number) =>
		new AnimationClip(name, 1, [
			new NumberKeyframeTrack('.position[x]', [0, 1], [to, to]),
			new NumberKeyframeTrack('.morphTargetInfluences[smile]', [0, 1], [1, 1]),
		]);
	return { root, clips: [clip('Walk', 1), clip('Run', 2)] };
}

describe('clip player', () => {
	it('holds one action a clip however often clips are switched', () => {
		const { root, clips } = robot();
		const player = createClipPlayer(root, clips, { keepMorphs: true });
		for (let at = 0; at < 100; at++) player.play(at % 2 ? 'Walk' : 'Run');
		expect(player.heldActions).toBe(2);
	});

	it('plays the clip chosen last, alone', () => {
		const { root, clips } = robot();
		const player = createClipPlayer(root, clips);
		player.play('Walk');
		player.update(0.1);
		expect(player.play('Run')).toBe(true);
		player.update(0.1);
		expect(root.position.x).toBe(2);
	});

	it('leaves morph targets to the customizer only when asked', () => {
		const kept = robot();
		const keeping = createClipPlayer(kept.root, kept.clips, { keepMorphs: true });
		keeping.play('Walk');
		keeping.update(0.1);
		expect(kept.root.morphTargetInfluences).toEqual([0.25]);

		const moved = robot();
		const moving = createClipPlayer(moved.root, moved.clips);
		moving.play('Walk');
		moving.update(0.1);
		expect(moved.root.morphTargetInfluences).toEqual([1]);
	});

	it('an unknown name plays nothing and returns the model to its own pose', () => {
		const { root, clips } = robot();
		const player = createClipPlayer(root, clips);
		player.play('Walk');
		player.update(0.1);
		expect(player.play('')).toBe(false);
		player.update(0.1);
		expect(root.position.x).toBe(0);
	});
});
