import { SITE_ORIGIN } from '#lib/experiences/experience-address.ts';
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

type Message = (inputs: Record<string, never>, options: { locale: Locale }) => string;

const HOSTED_ENDPOINT = `${SITE_ORIGIN}/api/mcp/public`;

const CONNECT = {
	title: m.showcase_mcp_connect_title,
	intro: m.showcase_mcp_connect_intro,
	optionHeader: m.showcase_mcp_connect_option,
	whenHeader: m.showcase_mcp_connect_when,
	needsHeader: m.showcase_mcp_connect_needs,
	hostedName: m.showcase_mcp_connect_hosted_name,
	hostedWhen: m.showcase_mcp_connect_hosted_when,
	hostedNeeds: m.showcase_mcp_connect_hosted_needs,
	containerName: m.showcase_mcp_connect_container_name,
	containerWhen: m.showcase_mcp_connect_container_when,
	containerNeeds: m.showcase_mcp_connect_container_needs,
	packageName: m.showcase_mcp_connect_package_name,
	packageWhen: m.showcase_mcp_connect_package_when,
	packageNeeds: m.showcase_mcp_connect_package_needs,
	hostedHeading: m.showcase_mcp_connect_hosted_heading,
	hostedOther: m.showcase_mcp_connect_hosted_other,
	containerHeading: m.showcase_mcp_connect_container_heading,
	containerBody: m.showcase_mcp_connect_container_body,
	othersHeading: m.showcase_mcp_connect_others_heading,
	othersModeling: m.showcase_mcp_connect_others_modeling,
	othersModelingLink: m.showcase_mcp_connect_others_modeling_link,
	othersRest: m.showcase_mcp_connect_others_rest,
} satisfies Record<string, Message>;

export type ConnectCopy = Record<keyof typeof CONNECT, string> & {
	hostedEndpoint: string;
	hostedCommand: string;
	containerCommand: string;
};

export function connectCopy(locale: Locale): ConnectCopy {
	const words = Object.fromEntries(
		Object.entries(CONNECT).map(([key, message]) => [key, (message as Message)({}, { locale })]),
	) as Record<keyof typeof CONNECT, string>;
	return {
		...words,
		hostedEndpoint: HOSTED_ENDPOINT,
		hostedCommand: `claude mcp add --transport http v10r ${HOSTED_ENDPOINT}`,
		containerCommand: [
			'claude mcp add --scope user --transport stdio v10r-patterns -- \\',
			'  podman run -i --rm --network=none -v /path/to/v10r:/v10r:ro \\',
			'  docker.io/oven/bun:1.4.5 bun /v10r/mcp/server.ts',
		].join('\n'),
	};
}
