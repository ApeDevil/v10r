export type DemoSessionOrigin = 'demo-start' | 'passkey' | 'transfer';

export type TransferStage =
	| 'pending'
	| 'claimed'
	| 'approved'
	| 'redeemed'
	| 'cancelled'
	| 'declined'
	| 'mismatched'
	| 'expired';

export type PasskeyPlacement = 'this-device' | 'phone';

export interface DemoSessionView {
	id: string;
	origin: DemoSessionOrigin;
	deviceHint: string;
	createdAt: string;
	current: boolean;
}

export interface DemoPasskeyView {
	reference: string;
	deviceType: string;
	backedUp: boolean;
	transports: string[];
	createdAt: string;
	lastUsedAt: string | null;
}

export interface DemoAccountView {
	label: string;
	expiresAt: string;
	sessions: DemoSessionView[];
	passkeys: DemoPasskeyView[];
}

export interface CrossDeviceStateView {
	passkeysAvailable: boolean;
	account: DemoAccountView | null;
}

export interface StartedTransferView {
	transferId: string;
	expiresAt: string;
	qrSvg: string;
}

export interface InitiatorTransferStatus {
	stage: TransferStage;
	expiresAt: string;
	receiverHint: string | null;
	sameNetwork: boolean | null;
	codesLeft: number;
}

export interface PhoneSessionStatus {
	sessionId: string;
	accountLabel: string;
}

export interface ReceiverTransferStatus {
	stage: TransferStage;
	expiresAt: string;
	accountLabel: string;
	replacing: PhoneSessionStatus | null;
}

export interface ReceiverClaimStatus extends ReceiverTransferStatus {
	matchCode: string;
}

export const CROSS_DEVICE_API = '/api/showcases/cross-device';
export const TRANSFER_FRAGMENT_KEY = 'transfer';
export const MATCH_CODE_LENGTH = 6;

export const POLL_FIRST_MS = 1000;
export const POLL_LONGEST_MS = 5000;
export const POLL_GROWTH = 1.5;
export const POLL_MAX_REQUESTS = 60;

export type PollStep = 'stop' | 'unchanged' | 'changed';

export function nextPollDelay(previousMs: number | null): number {
	if (previousMs === null) return POLL_FIRST_MS;
	return Math.min(POLL_LONGEST_MS, Math.round(previousMs * POLL_GROWTH));
}

export interface CrossDeviceCopy {
	intro: string;
	statusHeading: string;
	statusSignedOut: string;
	statusSignedIn: string;
	startAccount: string;
	signOut: string;
	difference: string;
	passkeyHeading: string;
	passkeyBody: string;
	passkeyPrerequisites: string;
	capabilityLabel: string;
	capabilityYes: string;
	capabilityNo: string;
	capabilityUnknown: string;
	capabilityNone: string;
	passkeysOff: string;
	signinPhone: string;
	signinAny: string;
	fallback: string;
	passkeysHeading: string;
	passkeysNone: string;
	passkeySynced: string;
	passkeySingle: string;
	addPasskeyPhone: string;
	addPasskeyHere: string;
	passkeySaved: string;
	signedInPasskey: string;
	signedInCross: string;
	ceremonyClosed: string;
	transferHeading: string;
	transferBody: string;
	transferNeedSession: string;
	transferStart: string;
	transferScan: string;
	transferQrLabel: string;
	transferWaiting: string;
	transferClaimed: string;
	transferOtherNetwork: string;
	transferEnterCode: string;
	transferCodeLabel: string;
	transferApprove: string;
	transferWrongCode: string;
	transferApproved: string;
	transferRedeemed: string;
	transferCancel: string;
	transferAgain: string;
	transferCancelled: string;
	transferDeclined: string;
	transferMismatched: string;
	transferExpired: string;
	sessionsHeading: string;
	sessionsCurrent: string;
	sessionsRevoke: string;
	originStart: string;
	originPasskey: string;
	originTransfer: string;
	receiverHeading: string;
	receiverOpening: string;
	receiverUnavailable: string;
	receiverCode: string;
	receiverInstructions: string;
	receiverNeverShare: string;
	receiverDecline: string;
	receiverSignedIn: string;
	receiverCheck: string;
	receiverSessionLive: string;
	receiverSessionEnded: string;
	receiverConsent: string;
	receiverReplacing: string;
	receiverAccept: string;
	receiverFailed: string;
	receiverDeclined: string;
	receiverClosed: string;
	errorGeneric: string;
	errorRate: string;
	tryHeading: string;
	trySteps: string;
	codeHeading: string;
	codeBody: string;
	codeOwnStart: string;
	codeStrangerStart: string;
	codeLaptopHeading: string;
	codeMakiHeading: string;
	codeShown: string;
	codeStrangerMessage: string;
	codeWaiting: string;
	codeEntryLabel: string;
	codeEnter: string;
	codeWrong: string;
	codeLocked: string;
	codeRequest: string;
	codeDeviceOwn: string;
	codeDeviceStranger: string;
	codeWarning: string;
	codeAdmin: string;
	codeApprove: string;
	codeRefuse: string;
	codeApprovedOwn: string;
	codeApprovedStranger: string;
	codeRefusedOwn: string;
	codeRefusedStranger: string;
	codeLaptopSignedIn: string;
	codeLaptopSignedOut: string;
	codeExpired: string;
	codeTimePass: string;
	codeReset: string;
	codeIdle: string;
}
