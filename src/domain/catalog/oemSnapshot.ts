import { z } from 'zod';

const nullableStrings = z.array(z.string()).nullable();
const bound = z.number().finite().positive().nullable();
export const catalogConfigurationSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  architecture: z.string().nullable(),
  capabilities: nullableStrings,
  disconnectedRoles: nullableStrings,
  gpuSupported: z.boolean().nullable(),
  gpuModels: nullableStrings,
  minNodes: bound,
  maxNodes: bound,
});
export const catalogPlatformSchema = z.object({
  id: z.string().uuid(),
  manufacturer: z.string().min(1),
  model: z.string().min(1),
  qualification: z.string().nullable(),
  configurations: z.array(catalogConfigurationSchema),
});
export const oemSnapshotSchema = z.object({
  version: z.literal(1),
  checkedAt: z.iso.datetime(),
  source: z.literal('https://azurelocalsolutions.azure.microsoft.com/'),
  platforms: z.array(catalogPlatformSchema).min(1),
}).superRefine((snapshot, ctx) => {
  const ids = new Set<string>();
  for (const platform of snapshot.platforms) {
    for (const id of [platform.id, ...platform.configurations.map((c) => c.id)]) {
      if (ids.has(id)) ctx.addIssue({ code: 'custom', message: `Duplicate catalog ID: ${id}` });
      ids.add(id);
    }
  }
});
export type OemSnapshot = z.infer<typeof oemSnapshotSchema>;
export type CatalogPlatform = z.infer<typeof catalogPlatformSchema>;
export type CatalogConfiguration = z.infer<typeof catalogConfigurationSchema>;
