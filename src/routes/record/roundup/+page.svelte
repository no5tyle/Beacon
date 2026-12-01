<!-- Roundup moved under Youth: an old link or bookmark goes there, keeping who was chosen -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { pagePath } from '#lib/paths.js';

	$effect(() => {
		goto(pagePath(`progress/roundup/${page.url.search}`), { replaceState: true });
	});
</script>
