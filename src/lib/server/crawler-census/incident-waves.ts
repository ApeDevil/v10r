export const INCIDENT_WAVES = [
	{ id: 'declaredBulk', from: '2026-12-02', to: '2026-12-05' },
	{ id: 'readerState', from: '2026-12-11', to: '2026-12-16' },
	{ id: 'conditions', from: '2026-12-16', to: null },
] as const;

export type IncidentWaveId = (typeof INCIDENT_WAVES)[number]['id'];

export function wavesOn(day: string): IncidentWaveId[] {
	return INCIDENT_WAVES.filter((wave) => wave.from <= day && (wave.to === null || day <= wave.to)).map(
		(wave) => wave.id,
	);
}
