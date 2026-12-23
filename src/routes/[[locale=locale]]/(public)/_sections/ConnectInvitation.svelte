<script lang="ts">
let { lead, command, link, linkLabel }: { lead: string; command: string; link: string; linkLabel: string } = $props();
</script>

<div class="home-connect">
	<p class="home-connect-lead">{lead}</p>
	<pre class="home-connect-command"><code>{command}</code></pre>
	<a class="home-connect-link focus-ring" href={link}>{linkLabel} →</a>
</div>
