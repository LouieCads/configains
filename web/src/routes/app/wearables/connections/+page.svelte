<script lang="ts">
	import ClientWearableConnections from '$lib/features/wearables/ClientWearableConnections.svelte';
	let { data, form } = $props();
</script>

<ClientWearableConnections {data} {form} />
