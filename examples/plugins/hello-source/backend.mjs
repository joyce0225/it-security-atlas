/**
 * Example Source Plugin (atlasApi: 1) — fetches live CISA KEV count or custom source data
 * and correlates entries against IT & Security Atlas terms.
 */
export async function activate({ host, publish }) {
  return {
    async call(method) {
      if (method === 'fetchSample') {
        const ds = await host.getDataset();
        const signal = {
          fetchedAt: new Date().toISOString(),
          matchedTerm: 'sbom-vex-vuln-mgmt',
          totalAtlasTerms: ds?.terms?.length ?? 0,
        };
        publish(signal);
        return signal;
      }
      throw new Error(`Unknown method: ${method}`);
    },
    dispose() {},
  };
}
