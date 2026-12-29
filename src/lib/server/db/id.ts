/**
 * Format: {prefix}_{12 hex chars}  (48 bits of entropy)
 */

function shortId(length = 12): string {
	return crypto.randomUUID().replace(/-/g, '').slice(0, length);
}

export const createId = {
	/** Custom palette: CP_a8f3e1b2c4d9 */
	palette: () => `CP_${shortId()}`,
	/** Blog post: pst_a8f3e1b2c4d9 */
	post: () => `pst_${shortId()}`,
	/** Blog revision: rev_a8f3e1b2c4d9 */
	revision: () => `rev_${shortId()}`,
	/** Blog tag: tag_a8f3e1b2c4d9 */
	tag: () => `tag_${shortId()}`,
	/** Blog domain: dom_a8f3e1b2c4d9 */
	domain: () => `dom_${shortId()}`,
	/** Blog asset: ast_a8f3e1b2c4d9 */
	asset: () => `ast_${shortId()}`,
	/** Blog post folder: pfd_a8f3e1b2c4d9 */
	postFolder: () => `pfd_${shortId()}`,
	/** Blog asset folder: afd_a8f3e1b2c4d9 */
	assetFolder: () => `afd_${shortId()}`,
	/** Desk folder: fld_a8f3e1b2c4d9 */
	folder: () => `fld_${shortId()}`,
	/** Desk file: fil_a8f3e1b2c4d9 */
	file: () => `fil_${shortId()}`,
	/** Desk spreadsheet: spr_a8f3e1b2c4d9 */
	spreadsheet: () => `spr_${shortId()}`,
	/** Desk theme preset: dtp_a8f3e1b2c4d9 */
	themePreset: () => `dtp_${shortId()}`,
	/** Desk record (self-describing attribute record): rcd_a8f3e1b2c4d9 */
	record: () => `rcd_${shortId()}`,
	/** Desk markdown: mkd_a8f3e1b2c4d9 */
	markdown: () => `mkd_${shortId()}`,
	/** Desk file revision (pre-image snapshot): drv_a8f3e1b2c4d9 */
	deskRevision: () => `drv_${shortId()}`,
	/** AI tool call: tcl_a8f3e1b2c4d9 */
	toolCall: () => `tcl_${shortId()}`,
	/** AI model call (one provider request of a turn): mcl_a8f3e1b2c4d9 */
	modelCall: () => `mcl_${shortId()}`,
	/** Agent proposal (plan-before-execute): prp_a8f3e1b2c4d9 */
	agentProposal: () => `prp_${shortId()}`,
	/** Desk workspace: wsp_a8f3e1b2c4d9 */
	workspace: () => `wsp_${shortId()}`,
	/** Feedback submission: fbk_a8f3e1b2c4d9 */
	feedback: () => `fbk_${shortId()}`,
	/** Blog comment: cmt_a8f3e1b2c4d9 */
	comment: () => `cmt_${shortId()}`,
	/** Auth capability grant: grn_a8f3e1b2c4d9 */
	grant: () => `grn_${shortId()}`,
	/** Auth grant request: grq_a8f3e1b2c4d9 */
	grantRequest: () => `grq_${shortId()}`,
	/** Neon branch operation (branch refresh): dbr_a8f3e1b2c4d9 — prefix predates the rename. */
	branchOperation: () => `dbr_${shortId()}`,
	/** Tribe: trb_a8f3e1b2c4d9 */
	tribe: () => `trb_${shortId()}`,
	/** Tribe post: tpo_a8f3e1b2c4d9 */
	tribePost: () => `tpo_${shortId()}`,
	/** Tribe rating: trt_a8f3e1b2c4d9 */
	tribeRating: () => `trt_${shortId()}`,
	/** Tribe report: trp_a8f3e1b2c4d9 */
	tribeReport: () => `trp_${shortId()}`,
	/** Tribe decision: tdc_a8f3e1b2c4d9 */
	tribeDecision: () => `tdc_${shortId()}`,
	uuid: () => crypto.randomUUID(),
} as const;
