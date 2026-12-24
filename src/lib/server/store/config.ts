/**
 * Object-storage policy — upload size caps, presigned-URL lifetime, and the per-namespace
 * object budgets that bound R2 growth.
 */

export const MAX_SHOWCASE_OBJECTS = 20;

export const MAX_BLOG_ASSETS = 100;

export const MAX_BLOG_UPLOAD_SIZE = 10 * 1024 * 1024;

export const MAX_BLOG_3D_UPLOAD_SIZE = 50 * 1024 * 1024;

export const MAX_UPLOAD_SIZE = 2 * 1024 * 1024;

/** Presigned URL expiry (seconds) */
export const PRESIGNED_URL_EXPIRY = 300;

export const STORAGE_ATTEMPTS = 2;

export const STORAGE_WAIT_LIMITS = {
	connectionTimeout: 1_500,
	requestTimeout: 4_000,
	socketTimeout: 4_000,
};
