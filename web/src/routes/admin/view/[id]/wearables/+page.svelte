<script lang="ts">
	import ClientWearables from '$lib/features/wearables/ClientWearables.svelte';
	let { data } = $props();
</script>

<ClientWearables {data} audience="coach" base={data.base} />
