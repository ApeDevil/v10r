export type RecoveryCodesCopy = Record<
	| 'recoveryHeading'
	| 'recoveryOnce'
	| 'recoveryCopy'
	| 'recoveryCopied'
	| 'recoveryCopyFailed'
	| 'recoveryDownload'
	| 'recoverySaved',
	string
>;

export type ProofCopy = Record<
	| 'freshTitle'
	| 'freshBody'
	| 'freshEmailNotEnough'
	| 'freshPasskey'
	| 'freshProvider'
	| 'freshCode'
	| 'freshEmail'
	| 'freshCancel'
	| 'freshFailed',
	string
>;
