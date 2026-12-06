import { AISDKError, APICallError, NoOutputGeneratedError } from 'ai';
import {
	type DiagnosticContext,
	type ErrorDiagnostic,
	errorDiagnostic,
	formatDiagnostic,
	ServerError,
} from '#lib/server/errors/index.ts';
import type { AiErrorKind, AiRequestRefusal } from '#lib/types/ai-error.ts';

export type { AiErrorKind };

export class AiError extends ServerError {
	constructor(
		public readonly kind: AiErrorKind,
		message: string,
		public readonly code?: string,
	) {
		super(kind, message, code);
		this.name = 'AiError';
	}

	override toStatus(): number {
		return aiErrorToStatus(this.kind);
	}
}

/** The provider's HTTP status is the one honest signal; null for a status this table does not know. */
function kindOfStatus(status: number | undefined): AiErrorKind | null {
	if (status === undefined) return null;
	if (status === 401 || status === 403) return 'authentication';
	if (status === 429) return 'rate_limit';
	if (status === 404) return 'model';
	if (status === 408) return 'timeout';
	if (status >= 500) return 'unavailable';
	return null;
}

/**
 * Classify an AI SDK / provider error into an AiError.
 *
 * The provider's message is READ to decide a kind (a 400 that names the token limit) but never
 * KEPT: the AiError carries the user-safe message of its kind and a code from a closed set (the
 * provider's status, or one of our constants). A provider's prose, body or headers can echo a
 * credential; nothing downstream (logs, traces, `toJSON`, responses) can reach them through here.
 */
export function classifyAiError(err: unknown): AiError {
	if (err instanceof AiError) return err;
	const classified = (kind: AiErrorKind, code?: string) => new AiError(kind, safeAiMessage(kind), code);

	const message =
		err instanceof Error
			? err.message
			: typeof (err as { message?: unknown })?.message === 'string'
				? (err as { message: string }).message
				: '';

	// The SDK's transport error carries the provider's own status. Its message is the
	// provider's prose ("You exceeded your current quota… retry in 33.5s") and is only
	// consulted for a status the table does not know (a 400 that names the token limit).
	if (APICallError.isInstance(err)) {
		const kind = kindOfStatus(err.statusCode);
		if (kind) return classified(kind, String(err.statusCode));
	}
	// "No output generated. Check the stream for errors." is the SDK's symptom of a failure it
	// already reported through `onError`; the cause is classified there. The text itself says
	// nothing — and its "gene-rate-d" once matched the rate-limit rule.
	if (NoOutputGeneratedError.isInstance(err)) return classified('unknown');

	// Raw fetch/undici errors report `status`; the SDK's `statusCode` was read above.
	const raw = (err as { statusCode?: unknown; status?: unknown })?.statusCode ?? (err as { status?: unknown })?.status;
	const status = typeof raw === 'number' && Number.isInteger(raw) && raw >= 100 && raw <= 599 ? raw : undefined;
	const code = (err as { code?: unknown })?.code;

	if (status === 401 || status === 403 || message.includes('authentication')) {
		return classified('authentication', String(status ?? 401));
	}
	if (status === 429 || /\brate[ -]?limit/i.test(message) || code === 'rate_limit_exceeded') {
		return classified('rate_limit', '429');
	}
	if (status === 404 || message.includes('model')) {
		return classified('model', String(status ?? 404));
	}
	if (message.includes('context length') || message.includes('token')) {
		return classified('context_length', 'CONTEXT_LENGTH');
	}
	if (message.includes('timeout') || message.includes('ETIMEDOUT')) {
		return classified('timeout', 'TIMEOUT');
	}
	if (message.includes('fetch failed') || message.includes('ECONNREFUSED')) {
		return classified('unavailable', 'NETWORK');
	}

	return classified('unknown', status !== undefined ? String(status) : undefined);
}

/**
 * The AI SDK's error names, listed (not matched by shape): a name is reported only when it is one
 * of these AND the value is a real `AISDKError` (the SDK's own marker). The list is the installed
 * SDK's; `errors.test.ts` fails when an upgrade adds or renames one.
 */
export const AI_SDK_ERROR_NAMES: ReadonlySet<string> = new Set([
	'AI_APICallError',
	'AI_DecisionRefusalError',
	'AI_DecisionUnsupportedQuestionTypeError',
	'AI_EmptyResponseBodyError',
	'AI_ExtractionRefusalError',
	'AI_ExtractionUnsupportedFieldTypeError',
	'AI_InvalidArgumentError',
	'AI_InvalidDataContentError',
	'AI_InvalidMessageRoleError',
	'AI_InvalidPromptError',
	'AI_InvalidResponseDataError',
	'AI_InvalidStreamPartError',
	'AI_InvalidToolApprovalError',
	'AI_InvalidToolApprovalSignatureError',
	'AI_InvalidToolInputError',
	'AI_JSONParseError',
	'AI_LoadAPIKeyError',
	'AI_LoadSettingError',
	'AI_MessageConversionError',
	'AI_MissingToolResultsError',
	'AI_NoContentGeneratedError',
	'AI_NoImageGeneratedError',
	'AI_NoObjectGeneratedError',
	'AI_NoOutputGeneratedError',
	'AI_NoSpeechGeneratedError',
	'AI_NoSuchModelError',
	'AI_NoSuchProviderError',
	'AI_NoSuchProviderReferenceError',
	'AI_NoSuchToolError',
	'AI_NoTranscriptGeneratedError',
	'AI_NoTranslationGeneratedError',
	'AI_NoVideoGeneratedError',
	'AI_RetryError',
	'AI_StreamAlreadyConsumedError',
	'AI_StreamProviderError',
	'AI_TooManyEmbeddingValuesForCallError',
	'AI_ToolCallNotFoundForApprovalError',
	'AI_ToolCallRepairError',
	'AI_ToolChoiceViolationError',
	'AI_TypeValidationError',
	'AI_UIMessageStreamError',
	'AI_UnsupportedFunctionalityError',
	'AI_UnsupportedModelVersionError',
]);

/** What an AI failure may say in a log or a trace: the safe diagnostic plus the classified kind. */
export interface AiDiagnostic extends ErrorDiagnostic {
	readonly aiKind: AiErrorKind;
	/** The SDK's own retry judgement for a transport error. */
	readonly retryable?: boolean;
}

/** The diagnostic of a provider / AI SDK failure, built from permitted fields only. */
export function aiDiagnostic(err: unknown): AiDiagnostic {
	const base = errorDiagnostic(err, (name, value) => AI_SDK_ERROR_NAMES.has(name) && AISDKError.isInstance(value));
	const retryable = APICallError.isInstance(err) ? err.isRetryable === true : undefined;
	return { ...base, aiKind: classifyAiError(err).kind, ...(retryable !== undefined ? { retryable } : {}) };
}

/** One safe log line for an AI failure: the caller's identifiers, then the diagnostic. */
export function describeAiFailure(err: unknown, context: DiagnosticContext = {}): string {
	const diagnostic = aiDiagnostic(err);
	return formatDiagnostic(diagnostic, {
		...context,
		aiKind: diagnostic.aiKind,
		...(diagnostic.retryable !== undefined ? { retryable: diagnostic.retryable } : {}),
	});
}

/** User-safe message per kind — never exposes provider internals. */
const SAFE_AI_MESSAGES: Record<AiErrorKind, string> = {
	authentication: 'AI service authentication failed. Please try again later.',
	rate_limit: 'The AI provider is over its limit right now. Please try again in a minute.',
	model: 'AI model unavailable. Please try again later.',
	context_length: 'Message too long for the AI to process. Try a shorter message.',
	timeout: 'AI service timed out. Please try again.',
	unavailable: 'AI service is temporarily unavailable.',
	budget: 'The daily AI budget is used up. Try again tomorrow.',
	unknown: 'An unexpected AI error occurred.',
};

/** Get a user-safe error message that won't leak provider details. */
export function safeAiMessage(kind: AiErrorKind): string {
	return SAFE_AI_MESSAGES[kind];
}

/**
 * The text of a stream's `error` frame: `[kind] user-safe message`. The chat clients parse
 * the `[kind]` prefix to pick their own wording; the provider's prose never reaches them.
 */
export function aiErrorFrameText(err: unknown): string {
	const { kind } = classifyAiError(err);
	return `[${kind}] ${safeAiMessage(kind)}`;
}

/** Map AiErrorKind to HTTP status code */
export function aiErrorToStatus(kind: AiErrorKind): number {
	switch (kind) {
		case 'authentication':
			return 502;
		case 'rate_limit':
		case 'budget':
			return 429;
		case 'model':
			return 502;
		case 'context_length':
			return 400;
		case 'timeout':
			return 504;
		case 'unavailable':
			return 503;
		default:
			return 500;
	}
}

/**
 * A pre-turn refusal as the door answers it: the declared refusal in the body and in the
 * `X-AI-Error-Kind` header, so the client reads one vocabulary whichever way it looks.
 */
export function aiRequestRefusal(refusal: AiRequestRefusal, status: number, message: string): Response {
	return Response.json({ error: { code: refusal, message } }, { status, headers: { 'X-AI-Error-Kind': refusal } });
}
