export const MOTIONS = ['unfold', 'ambient', 'narrative'] as const;
export type MotionName = (typeof MOTIONS)[number];

declare global {
	interface Window {
		motionPage: {
			show: (t: number) => void;
			/** There and back, one picture per animation frame however long it takes. */
			play: (pictures: number) => Promise<void>;
		};
	}
}
