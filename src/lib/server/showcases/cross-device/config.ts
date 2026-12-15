export const DEMO_ACCOUNT_TTL_MS = 2 * 60 * 60 * 1000;
export const DEMO_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
export const CHALLENGE_TTL_MS = 3 * 60 * 1000;
export const TRANSFER_TTL_MS = 3 * 60 * 1000;
export const RECEIVER_COOKIE_TTL_MS = TRANSFER_TTL_MS;

export const MAX_WRONG_CODES = 3;
export const MATCH_CODE_DIGITS = 6;
export const MAX_LIVE_SESSIONS_PER_ACCOUNT = 6;
export const MAX_PASSKEYS_PER_ACCOUNT = 5;
export const MAX_LIVE_DEMO_ACCOUNTS = 300;
export const SWEEP_BATCH = MAX_LIVE_DEMO_ACCOUNTS;

export const CROSS_DEVICE_START_LIMIT = { max: 10, window: '600 s' } as const;
export const CROSS_DEVICE_CEREMONY_LIMIT = { max: 30, window: '60 s' } as const;
export const CROSS_DEVICE_STATUS_LIMIT = { max: 120, window: '60 s' } as const;
export const CROSS_DEVICE_BODY_BYTES = 16 * 1024;
