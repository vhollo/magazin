<script lang="ts">
  import LegalDocument from '$lib/components/LegalDocument.svelte';
  let { data } = $props();
</script>

<LegalDocument doc={data.doc} sitename={data.conf?.sitename} />
