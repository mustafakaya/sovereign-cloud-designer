import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { oemSnapshotSchema } from '../src/domain/catalog/oemSnapshot.ts';

const source = 'https://azurelocalsolutions.azure.microsoft.com/';
const strings = z.array(z.string()).nullish();
const number = z.number().finite().nonnegative().nullish();
const configuration = z.object({
  configurationId: z.string().uuid(), configurationName: z.string().min(1),
  isArchived: z.boolean(),
  architecture: z.string().nullish(), solutionCapabilities: strings, disconnectedOperationRoles: strings,
  clusterSize: z.object({ minimum: number, maximum: number }).nullish(),
  gpuDetails: z.object({ isGpuSupported: z.boolean().nullish(), gpuDda: strings, gpuP: strings }).nullish(),
});
const responseSchema = z.object({
  status: z.literal(200),
  data: z.object({
    currentPage: z.number().int().positive(), totalPages: z.number().int().positive().max(100),
    totalResults: z.number().int().positive().max(2400),
    platforms: z.array(z.object({ properties: z.object({
      platformId: z.string().uuid(), platformName: z.string().min(1), vendorName: z.string().min(1),
      isArchived: z.boolean(), qualificationGeneration: z.string().nullish(),
      configurations: z.array(configuration),
    }) })),
  }),
});

async function fetchPage(page) {
  const response = await fetch(new URL('api/catalog/default/search', source), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      resourceType: 'Platforms', searchText: '', filters: [{ name: 'lifecycleStage', values: ['1', '2'] }],
      sortOptions: null, page, pageSize: 24,
    }),
    redirect: 'error', signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Catalog page ${page} failed: HTTP ${response.status}`);
  const text = await response.text();
  if (Buffer.byteLength(text) > 16 * 1024 ** 2) throw new Error(`Catalog page ${page} exceeds 16 MiB.`);
  const data = responseSchema.parse(JSON.parse(text)).data;
  if (data.currentPage !== page) throw new Error(`Catalog returned the wrong page (${data.currentPage}, expected ${page}).`);
  return data;
}

async function main() {
  const first = await fetchPage(1);
  const platforms = [...first.platforms];
  for (let page = 2; page <= first.totalPages; page++) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const data = await fetchPage(page);
    if (data.totalPages !== first.totalPages || data.totalResults !== first.totalResults)
      throw new Error('Catalog changed during pagination. Retry the refresh; the existing snapshot is unchanged.');
    platforms.push(...data.platforms);
  }
  if (platforms.length !== first.totalResults) throw new Error('Catalog pagination is incomplete.');
  const snapshot = oemSnapshotSchema.parse({
    version: 1, checkedAt: new Date().toISOString(), source,
    platforms: platforms.map(({ properties: p }) => {
      if (p.isArchived) throw new Error(`An archived platform was returned by the active catalog: ${p.platformId}`);
      return {
        id: p.platformId, manufacturer: p.vendorName, model: p.platformName,
        qualification: p.qualificationGeneration ?? null,
        configurations: p.configurations.filter((c) => !c.isArchived).map((c) => ({
          id: c.configurationId, name: c.configurationName, architecture: c.architecture || null,
          capabilities: c.solutionCapabilities ?? null, disconnectedRoles: c.disconnectedOperationRoles ?? null,
          gpuSupported: c.gpuDetails?.isGpuSupported ?? null,
          gpuModels: c.gpuDetails ? [...new Set([...(c.gpuDetails.gpuDda ?? []), ...(c.gpuDetails.gpuP ?? [])])] : null,
          minNodes: c.clusterSize?.minimum || null, maxNodes: c.clusterSize?.maximum || null,
        })).sort((a, b) => a.id.localeCompare(b.id)),
      };
    }).sort((a, b) => a.id.localeCompare(b.id)),
  });
  const output = fileURLToPath(new URL('../src/domain/catalog/oem-catalog.json', import.meta.url));
  const temporary = `${output}.tmp`;
  await mkdir(fileURLToPath(new URL('../src/domain/catalog/', import.meta.url)), { recursive: true });
  try {
    await writeFile(temporary, `${JSON.stringify(snapshot)}\n`);
    await rename(temporary, output);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log(`Refreshed ${snapshot.platforms.length} platforms and ${snapshot.platforms.reduce((n, p) => n + p.configurations.length, 0)} configurations at ${snapshot.checkedAt}.`);
}

main().catch((error) => {
  console.error(`OEM catalog refresh failed: ${error.message}`);
  process.exitCode = 1;
});
