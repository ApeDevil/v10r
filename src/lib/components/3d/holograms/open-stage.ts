import { WebGLRenderer } from 'three';
import { releaseOnDispose } from '#lib/components/composites/demand-canvas/release-canvas.ts';
import { TalkStage } from './talk-stage.ts';
import { VeloPresenter } from './velo-presenter.ts';

export async function openStage(
	canvas: HTMLCanvasElement,
	figure: string | ArrayBuffer,
	fontFamily: string,
): Promise<TalkStage> {
	const [presenter] = await Promise.all([
		VeloPresenter.load(figure),
		document.fonts.load(`600 48px ${fontFamily}`).catch(() => []),
	]);
	const stage = new TalkStage(
		releaseOnDispose(new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })),
		fontFamily,
	);
	stage.setPresenter(presenter);
	return stage;
}
