export const SIGN_IN_CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';
export const SIGN_IN_CODE_LENGTH = 8;
export const DEVICE_SIGN_IN_API = '/api/device-sign-in';
export const DEVICE_SIGN_IN_APPROVAL_PATH = '/auth/device';
export const DEVICE_SIGN_IN_CODE_FRAGMENT_KEY = 'code';

export type DeviceSignInStage = 'pending' | 'claimed' | 'approved' | 'denied' | 'redeemed' | 'cancelled' | 'expired';

export interface StartedDeviceSignInWire {
	code: string;
	expiresAt: string;
	approvalAddress: string;
	qrSvg: string;
}

export interface DeviceSignInStatusWire {
	stage: DeviceSignInStage;
	expiresAt: string;
	approvingAccount: { name: string; email: string } | null;
}

export interface DeviceSignInApprovalWire {
	requestId: string;
	requesterDevice: string;
	createdAt: string;
	expiresAt: string;
	needsFreshVerification: boolean;
}

export interface DeviceSignInDecisionWire {
	stage: 'approved' | 'denied';
}

export interface DeviceSignInRedemptionWire {
	signedIn: true;
	account: { name: string; email: string };
}
