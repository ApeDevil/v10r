import { redisRefusal } from '#lib/server/cache/index.ts';
import { REDIS_COMMAND_RESERVE } from './config';
import { createReserveGauge, type ReserveLevel } from './reserve-level';

const gauge = createReserveGauge({
	policy: REDIS_COMMAND_RESERVE,
	signal: () => ({ reading: null, refused: redisRefusal() === 'quota' }),
});

/** This instance's level for the Upstash command allowance; reads no provider. */
export function redisCommandReserve(): ReserveLevel {
	return gauge.level();
}
