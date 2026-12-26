<script lang="ts">
interface Props {
	credit: { author: string; license: string; source: string };
}

let { credit }: Props = $props();
</script>

<p class="text-fluid-xs text-muted mt-2">
	Example picture: <a href={credit.source} target="_blank" rel="noreferrer noopener">{credit.author}</a>, {credit.license}
</p>
