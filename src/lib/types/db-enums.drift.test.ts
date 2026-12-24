/**
 * Keeps `db-enums.ts` attached to the columns it mirrors.
 *
 * Order is asserted too, not just membership: several of these sets are rendered as
 * ordered option lists, and a silent reordering of the pgEnum would reorder the UI.
 */
import { describe, expect, it } from 'vitest';
import { aiSurfaceEnum } from '#lib/server/db/schema/ai/conversation.ts';
import {
	externalDeliveryEnum,
	externalOperationStatusEnum,
	externalProtocolEnum,
} from '#lib/server/db/schema/ai/external-operation.ts';
import { externalReversibilityEnum, mcpPeerAudienceEnum } from '#lib/server/db/schema/ai/mcp-peer.ts';
import { proposalRevertStatusEnum, proposalStatusEnum } from '#lib/server/db/schema/ai/proposal.ts';
import { proposalStepKindEnum } from '#lib/server/db/schema/ai/proposal-step.ts';
import { aiProviderEnum } from '#lib/server/db/schema/ai/provider-connection.ts';
import { consentTierEnum } from '#lib/server/db/schema/analytics/events.ts';
import { userSurfaceEnum } from '#lib/server/db/schema/analytics/user-events.ts';
import { commentStatusEnum } from '#lib/server/db/schema/blog/comment.ts';
import { postStatusEnum } from '#lib/server/db/schema/blog/post.ts';
import { fileTypeEnum } from '#lib/server/db/schema/desk/file.ts';
import { nameSourceVendorEnum } from '#lib/server/db/schema/name-check/source-connection.ts';
import { notificationTypeEnum } from '#lib/server/db/schema/notifications/notifications.ts';
import {
	dateFormatEnum,
	displayDensityEnum,
	themeEnum,
} from '#lib/server/db/schema/personalization/user-preferences.ts';
import { chunkLevelEnum } from '#lib/server/db/schema/retrieval/chunk.ts';
import * as clientMirrors from './db-enums';
import {
	AI_PROVIDER_IDS,
	AI_SURFACES,
	CHUNK_LEVELS,
	COMMENT_STATUSES,
	CONSENT_TIERS,
	DATE_FORMATS,
	DESK_FILE_TYPES,
	DISPLAY_DENSITIES,
	EXTERNAL_DELIVERIES,
	EXTERNAL_OPERATION_STATUSES,
	EXTERNAL_PROTOCOLS,
	EXTERNAL_REVERSIBILITIES,
	MCP_PEER_AUDIENCES,
	NAME_SOURCE_VENDORS,
	NOTIFICATION_TYPES,
	POST_STATUSES,
	PROPOSAL_REVERT_STATUSES,
	PROPOSAL_STATUSES,
	PROPOSAL_STEP_KINDS,
	THEMES,
	USER_SURFACES,
} from './db-enums';

const MIRRORS: ReadonlyArray<[string, readonly string[], readonly string[]]> = [
	['blog.post_status', POST_STATUSES, postStatusEnum.enumValues],
	['retrieval.chunk_level', CHUNK_LEVELS, chunkLevelEnum.enumValues],
	['blog.comment_status', COMMENT_STATUSES, commentStatusEnum.enumValues],
	['app.theme', THEMES, themeEnum.enumValues],
	['app.display_density', DISPLAY_DENSITIES, displayDensityEnum.enumValues],
	['app.date_format', DATE_FORMATS, dateFormatEnum.enumValues],
	['ai.ai_surface', AI_SURFACES, aiSurfaceEnum.enumValues],
	['ai.ai_provider', AI_PROVIDER_IDS, aiProviderEnum.enumValues],
	['ai.agent_proposal_status', PROPOSAL_STATUSES, proposalStatusEnum.enumValues],
	['ai.agent_proposal_step_kind', PROPOSAL_STEP_KINDS, proposalStepKindEnum.enumValues],
	['ai.agent_proposal_revert_status', PROPOSAL_REVERT_STATUSES, proposalRevertStatusEnum.enumValues],
	['ai.agent_external_operation_status', EXTERNAL_OPERATION_STATUSES, externalOperationStatusEnum.enumValues],
	['ai.agent_external_delivery', EXTERNAL_DELIVERIES, externalDeliveryEnum.enumValues],
	['ai.agent_external_protocol', EXTERNAL_PROTOCOLS, externalProtocolEnum.enumValues],
	['ai.external_reversibility', EXTERNAL_REVERSIBILITIES, externalReversibilityEnum.enumValues],
	['ai.mcp_peer_audience', MCP_PEER_AUDIENCES, mcpPeerAudienceEnum.enumValues],
	['notifications.notification_type', NOTIFICATION_TYPES, notificationTypeEnum.enumValues],
	['analytics.consent_tier', CONSENT_TIERS, consentTierEnum.enumValues],
	['analytics.user_surface', USER_SURFACES, userSurfaceEnum.enumValues],
	['desk.file_type', DESK_FILE_TYPES, fileTypeEnum.enumValues],
	['name_check.name_source_vendor', NAME_SOURCE_VENDORS, nameSourceVendorEnum.enumValues],
];

describe('client mirrors of database enums', () => {
	it('binds every value list the client module exports', () => {
		const exported = Object.entries(clientMirrors).filter(([, value]) => Array.isArray(value));
		const bound = new Set<unknown>(MIRRORS.map(([, mirror]) => mirror));
		expect(exported.length).toBeGreaterThan(0);
		expect(exported.filter(([, value]) => !bound.has(value)).map(([name]) => name)).toEqual([]);
	});

	for (const [column, mirror, enumValues] of MIRRORS) {
		it(`${column} matches its mirror, order included`, () => {
			expect([...mirror]).toEqual([...enumValues]);
		});
	}
});
