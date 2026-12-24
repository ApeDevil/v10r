<script lang="ts">
import ToastContainer from '#lib/components/composites/toast/ToastContainer.svelte';
import { setToastContext } from '#lib/state/toast.svelte.ts';
import ToastsPage from '../../../src/routes/[[locale=locale]]/(public)/showcases/shell/toasts/+page.svelte';

setToastContext();
</script>

<ToastsPage />
<ToastContainer />
