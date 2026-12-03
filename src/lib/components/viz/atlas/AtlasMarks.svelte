<script lang="ts">
/**
 * The Atlas notation's end marks and ground textures, as SVG definitions: an arrowhead at a
 * foundation, a diamond on a whole (filled when the constituent is required), a hollow triangle at a
 * generalization, an open arrowhead for a reference; stipple and hatching for ground. `prefix` keeps
 * the ids of two drawings on one page apart.
 */
let { prefix }: { prefix: string } = $props();
</script>

<defs>
	<marker id="{prefix}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
		<path d="M0,1 L9,5 L0,9 z" class="builds" />
	</marker>
	<marker id="{prefix}-triangle" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
		<path d="M1,1 L11,6 L1,11 z" class="specializes" />
	</marker>
	<marker id="{prefix}-diamond" viewBox="0 0 14 10" refX="1" refY="5" markerWidth="11" markerHeight="8" orient="auto">
		<path d="M1,5 L7,1 L13,5 L7,9 z" class="composes" />
	</marker>
	<marker id="{prefix}-diamond-open" viewBox="0 0 14 10" refX="1" refY="5" markerWidth="11" markerHeight="8" orient="auto">
		<path d="M1,5 L7,1 L13,5 L7,9 z" class="composes open" />
	</marker>
	<marker id="{prefix}-open" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
		<path d="M1,1 L9,5 L1,9" class="references" />
	</marker>
	<pattern id="{prefix}-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
		<line x1="0" y1="0" x2="0" y2="6" class="hatch" />
	</pattern>
	<pattern id="{prefix}-stipple" width="8" height="8" patternUnits="userSpaceOnUse">
		<circle cx="1" cy="1" r="0.7" class="stipple" />
	</pattern>
</defs>

<style>
	.builds {
		fill: var(--color-primary);
	}
	.composes {
		fill: var(--color-accent);
	}
	.composes.open {
		fill: var(--surface-1);
		stroke: var(--color-accent);
		stroke-width: 1.3;
	}
	.specializes {
		fill: var(--surface-1);
		stroke: var(--color-fg);
		stroke-width: 1.3;
	}
	.references {
		fill: none;
		stroke: var(--color-muted);
		stroke-width: 1.4;
	}
	.hatch {
		stroke: var(--color-muted);
		stroke-width: 0.6;
		opacity: 0.5;
	}
	.stipple {
		fill: var(--color-muted);
		opacity: 0.6;
	}
</style>
