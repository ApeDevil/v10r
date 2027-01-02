import { type AttackReport, type AttackStep, type AttackVerdict, shownBytes } from './attack-report';
import {
	agreeOnKey,
	createExchangePair,
	createSigner,
	type Signer,
	sealText,
	unsealText,
} from './browser-cryptography';

export const MESSAGE_ATTACKS = {
	'open-later': ['fresh-keys'],
	'send-again': ['counted-once'],
	'steal-pass': ['pass-expires', 'pass-bound'],
} as const;

export type MessageAttack = keyof typeof MESSAGE_ATTACKS;
export type MessageProtection = (typeof MESSAGE_ATTACKS)[MessageAttack][number];
type Protections = ReadonlySet<MessageProtection>;

const PASS_LIFETIME_MS = 5 * 60_000;
const ONE_DAY_MS = 24 * 60 * 60_000;

export function attackMessage(attack: MessageAttack, protections: Protections, message: string): Promise<AttackReport> {
	if (attack === 'open-later') return openLater(protections, message);
	return attack === 'send-again' ? sendAgain(protections) : stealPass(protections);
}

async function openLater(protections: Protections, message: string): Promise<AttackReport> {
	const visitor = await createExchangePair();
	const siteMainKey = await createExchangePair();
	const siteKeyOfTheDay = protections.has('fresh-keys') ? await createExchangePair() : siteMainKey;
	const recorded = {
		visitorOpenValue: visitor.open,
		sealed: await sealText(await agreeOnKey(visitor.secret, siteKeyOfTheDay.open), message),
	};
	const leakedMainKey = siteMainKey.secret;
	const opened = await unsealText(await agreeOnKey(leakedMainKey, recorded.visitorOpenValue), recorded.sealed);
	const bytes = shownBytes(recorded.sealed.bytes);
	return {
		steps: [
			{ by: 'you', event: 'sealedSent', bytes },
			{ by: 'attacker', event: 'recorded', bytes },
			{ by: 'attacker', event: 'mainKeyLeaks' },
			opened === message
				? { by: 'attacker', event: 'recordingOpens' }
				: { by: 'target', event: 'recordingStaysShut', refused: true },
		],
		verdict: opened === message ? 'worked' : 'failed',
	};
}

async function sendAgain(protections: Protections): Promise<AttackReport> {
	const visitor = await createSigner();
	const order = new TextEncoder().encode(JSON.stringify({ order: 'pizza', number: crypto.randomUUID() }));
	const signature = await visitor.sign(order);
	const usedNumbers = new Set<string>();
	let pizzas = 0;

	async function receive(): Promise<boolean> {
		if (!(await visitor.verifies(signature, order))) return false;
		const { number } = JSON.parse(new TextDecoder().decode(order)) as { number: string };
		if (protections.has('counted-once') && usedNumbers.has(number)) return false;
		usedNumbers.add(number);
		pizzas += 1;
		return true;
	}

	const bytes = shownBytes(signature);
	await receive();
	const steps: AttackStep[] = [
		{ by: 'you', event: 'orderSent', bytes },
		{ by: 'target', event: 'orderAccepted', count: pizzas },
		{ by: 'attacker', event: 'orderRepeated', bytes },
	];
	const repeatAccepted = await receive();
	steps.push(
		repeatAccepted
			? { by: 'target', event: 'orderAccepted', count: pizzas }
			: { by: 'target', event: 'orderRefused', count: pizzas, refused: true },
	);
	return { steps, verdict: repeatAccepted ? 'worked' : 'failed' };
}

interface Pass {
	bytes: Uint8Array<ArrayBuffer>;
	signature: Uint8Array<ArrayBuffer>;
}

async function stealPass(protections: Protections): Promise<AttackReport> {
	const [site, ownDevice, attackersDevice] = await Promise.all([createSigner(), createSigner(), createSigner()]);
	const issuedAt = Date.now();
	const passBytes = new TextEncoder().encode(JSON.stringify({ for: 'you', issuedAt }));
	const pass: Pass = { bytes: passBytes, signature: await site.sign(passBytes) };

	async function answerTo(holder: Signer, now: number): Promise<'welcome' | 'expired' | 'otherDevice'> {
		if (!(await site.verifies(pass.signature, pass.bytes))) throw new Error('The site must know its own pass');
		const { issuedAt } = JSON.parse(new TextDecoder().decode(pass.bytes)) as { issuedAt: number };
		if (protections.has('pass-expires') && now - issuedAt > PASS_LIFETIME_MS) return 'expired';
		if (protections.has('pass-bound')) {
			const question = crypto.getRandomValues(new Uint8Array(32));
			if (!(await ownDevice.verifies(await holder.sign(question), question))) return 'otherDevice';
		}
		return 'welcome';
	}

	const atOnce = await answerTo(attackersDevice, issuedAt);
	const nextDay = await answerTo(attackersDevice, issuedAt + ONE_DAY_MS);
	const bytes = shownBytes(pass.signature);
	const verdicts: Record<string, AttackVerdict> = { 'true,true': 'worked', 'true,false': 'limited' };
	return {
		steps: [
			{ by: 'you', event: 'passIssued', bytes },
			{ by: 'attacker', event: 'passCopied', bytes },
			{ by: 'attacker', event: 'passShownAtOnce' },
			{ by: 'target', event: atOnce, refused: atOnce !== 'welcome' },
			{ by: 'attacker', event: 'passShownNextDay' },
			{ by: 'target', event: nextDay, refused: nextDay !== 'welcome' },
		],
		verdict: verdicts[`${atOnce === 'welcome'},${nextDay === 'welcome'}`] ?? 'failed',
	};
}
