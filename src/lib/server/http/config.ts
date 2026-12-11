/**
 * Default rate limits for API routes that have no domain-specific budget of their own.
 * A limit used by exactly one endpoint belongs at that endpoint, not here.
 */

export const WRITE_RATE_LIMIT_MAX = 10;

export const WRITE_RATE_LIMIT_WINDOW = '60 s';

export const READ_RATE_LIMIT_MAX = 30;

export const READ_RATE_LIMIT_WINDOW = '60 s';
