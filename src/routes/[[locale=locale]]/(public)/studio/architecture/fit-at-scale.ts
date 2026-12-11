/**
 * The overview's "Fit at scale" section, built for one locale in the build: the illustrative demand
 * mixes, each read across the six reference architectures by `architectureFits`, the same projection
 * `explore_architecture` with `demand` renders. Only `+page.server.ts` imports this; the section is
 * drawn there with `svelte/server`, so the page's script carries no model, no prices and no words.
 */
import type { PriceList } from '#lib/ced/workload-cost.ts';
import type { Locale } from '#lib/i18n/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { architectureFits } from '#lib/scalability/architecture-fit.ts';
import { DEMAND_MIX_EXAMPLES } from '#lib/scalability/demand-mix.ts';
import { band, factor, figure, money, share } from '../../scalability/figures.ts';
import { scaleCopy } from '../../scalability/page-copy.ts';

export function fitAtScale(prices: PriceList & { currency: string }, locale: Locale) {
	const copy = scaleCopy(locale);
	const options = { locale };
	const say = (value: number) => figure(value, locale);
	return {
		copy: {
			title: m.studio_fit_title({}, options),
			lead: m.studio_fit_lead({}, options),
			illustrative: copy.illustrativeNote,
			architecture: copy.architecture,
			serves: m.studio_fit_serves({}, options),
			served: copy.servedShare,
			bindsFirst: copy.bindsFirst,
			month: copy.listMonth,
			standing: copy.standingParts,
			moves: m.studio_fit_moves({}, options),
			noMoves: m.studio_fit_no_moves({}, options),
			labLink: m.studio_fit_lab_link({}, options),
			agents: m.studio_fit_agents({}, options),
			limits: copy.limitsHeading,
		},
		lab: localizeHref('/scalability#lab', { locale }),
		mixes: DEMAND_MIX_EXAMPLES.map((example) => {
			const result = architectureFits(example.mix, prices);
			if (!result.ok) throw new Error(`The scale model refuses the ${example.id} demand mix`);
			const { monthly } = example.mix;
			return {
				id: example.id,
				title: copy.examples[example.id as keyof typeof copy.examples],
				mix: m.studio_fit_mix(
					{
						reading: say(monthly.reading),
						write: say(monthly.write),
						agents: say(monthly['agent-call']),
						crawls: say(monthly['crawler-fetch']),
						peak: say(example.mix.peakToAverage),
					},
					options,
				),
				fits: result.fits.map((fit) => ({
					id: fit.architecture,
					title: copy.architectures[fit.architecture],
					current: fit.current,
					serves:
						fit.unsupported.length === 0
							? m.studio_fit_every_class({}, options)
							: m.studio_fit_unsupported(
									{ classes: fit.unsupported.map((entry) => copy.classes[entry]).join(', ') },
									options,
								),
					served: band(fit.servedShare.low, fit.servedShare.high, locale, share),
					bottleneck: fit.bottleneck && {
						label: fit.bottleneck.label,
						headroom: band(fit.bottleneck.headroomFactor.low, fit.bottleneck.headroomFactor.high, locale, factor),
						binding: fit.bottleneck.binding,
						consequence: fit.bottleneck.consequence ? copy.consequences[fit.bottleneck.consequence] : null,
						kind: copy.kinds[fit.bottleneck.headroomFactor.kind],
					},
					month: `${fit.month.total === null ? '—' : money(fit.month.total, locale, prices.currency)}${fit.month.coverage === 'partial' ? ` (${copy.economicsFloor})` : ''}`,
					standing: fit.standingUnits,
					moves: fit.criteria.map((criterion) => ({
						direction: criterion.direction === 'expands' ? copy.expands : copy.simplifies,
						to: copy.architectures[criterion.to],
						constraint: copy.constraints[criterion.constraint],
						now: criterion.value
							? `${band(criterion.value.low, criterion.value.high, locale)} ${criterion.value.unit}`
							: copy.notComputed,
						position: criterion.position ? copy.positions[criterion.position] : '',
						range: criterion.range
							? `${say(criterion.range.low)}–${say(criterion.range.high)} ${criterion.range.unit}`
							: copy.yesOrNo,
						signal: criterion.signal,
					})),
				})),
			};
		}),
	};
}

export type FitAtScale = ReturnType<typeof fitAtScale>;
