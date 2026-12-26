<script lang="ts">
import { ErrorDisplay } from '#lib/components/composites/index.ts';
import { page } from '$app/state';
</script>

<ErrorDisplay
	status={page.status}
	message={page.error?.message}
	errorId={page.error?.errorId}
/>
