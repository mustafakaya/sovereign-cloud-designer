import { modelByName } from '../../domain/catalog/models';
import { serviceByLabel, statusIn, type Status } from '../../domain/catalog/services';
import type { AiScenario } from '../../domain/design';
import type { Ctx } from '../builder';
import type { FlowId, Glyph } from '../types';

export const hasInferenceCore = (ai: readonly AiScenario[]) => ai.some((s) => s !== 'Training' && s !== 'GPU-as-a-Service');

interface Stage {
  id: string;
  label: string;
  sub?: string;
  glyph: Glyph;
  icon?: string;
  support?: Status;
  note?: string;
}

const PREVIEW: Status = 'Preview / planned';

/** Scenario-driven AI components. Only the pipelines for selected scenarios are generated. */
export function sovereignAi(ctx: Ctx) {
  const { d, b, anchors } = ctx;
  if (!d.ai.length) return;
  const foundry = serviceByLabel('Foundry Local');
  const core = hasInferenceCore(d.ai);
  const modelSpec = modelByName(d.model);

  b.group('g.ai', {
    kind: 'ai-layer', layer: 'ai', parentId: 'site.primary', collapsible: true,
    label: 'Sovereign AI', sublabel: d.ai.join(' · '), layout: { dir: 'column', gap: 10, pad: 10 },
  });

  if (core) {
    b.group('ai.core', { kind: 'ai-group', layer: 'ai', parentId: 'g.ai', label: 'Model serving & inference', layout: { dir: 'row', gap: 40, pad: 8, justify: 'start' } });
    const p = { layer: 'ai' as const, parentId: 'ai.core' };
    b.chip('ai.app', {
      ...p, kind: 'ai-stage', glyph: 'app', label: d.ai.length === 1 && d.ai[0] === 'Enterprise assistant' ? 'Assistant application' : 'AI applications',
      sublabel: 'Calls the model-serving endpoint',
    });
    b.chip('ai.endpoint', { ...p, kind: 'ai-stage', glyph: 'api', label: 'Model-serving endpoint', sublabel: 'Secure local inference API', support: 'Requires validation', supportNote: 'Endpoint availability depends on the model and runtime.' });
    b.chip('ai.runtime', {
      ...p, kind: 'ai-runtime', icon: 'ai.svg', label: 'Foundry Local runtime', sublabel: 'Runtime for the selected model',
      support: foundry ? statusIn(foundry, d.mode) : 'Unknown', supportNote: foundry?.note,
    });
    b.chip('ai.model', {
      ...p, kind: 'ai-model', glyph: 'model', label: d.model, sublabel: `${modelSpec?.category ?? d.modelCategory} · ${modelSpec?.params ?? 'Unknown'}`,
      support: modelSpec?.support ?? 'Unknown', supportNote: modelSpec?.supportNote ?? 'Model is not in the loaded catalog; availability and GPU requirements are unknown.',
      meta: { model: d.model },
    });
    if (d.guardrailModel !== 'None') {
      const g = modelByName(d.guardrailModel);
      b.chip('ai.guardrails', { ...p, kind: 'ai-model', glyph: 'lock', label: 'Guardrails', sublabel: d.guardrailModel, support: g?.support ?? 'Unknown', supportNote: g?.supportNote, meta: { model: d.guardrailModel } });
      b.link('ai.endpoint', 'ai.guardrails', 'inference', 'Screens', 'The guardrail model screens prompts and responses.');
    }
    b.link('ai.app', 'ai.endpoint', 'inference', 'Requests', 'Applications send inference requests to the local model-serving endpoint.', true);
    b.link('ai.endpoint', 'ai.runtime', 'inference', 'Routes', 'The endpoint routes requests to the model runtime.');
    b.link('ai.runtime', 'ai.model', 'inference', 'Serves', 'The runtime loads and serves the selected model.');
    b.link('ai.runtime', 'phys.gpu', 'inference', 'GPU inference', 'The runtime executes inference on GPU hardware inside the physical infrastructure.', true);
    anchors.model = 'ai.model';
  }

  const scenarioGroups: string[] = [];
  const addScenario = (key: string, title: string, flow: FlowId, stages: Stage[], chain: boolean, links: [string, string, string, string?][]) => {
    const gid = `ai.${key}`;
    scenarioGroups.push(gid);
    b.group(gid, { kind: 'ai-group', layer: 'ai', parentId: 'ai.scenarios', label: title, layout: { dir: 'row', gap: 40, pad: 8, justify: 'start' }, meta: { stages: stages.length } });
    for (const s of stages) {
      b.chip(s.id, { kind: 'ai-stage', layer: 'ai', parentId: gid, label: s.label, sublabel: s.sub, glyph: s.glyph, icon: s.icon, support: s.support, supportNote: s.note, meta: { scenario: title } });
    }
    if (chain) for (let i = 0; i < stages.length - 1; i++) b.link(stages[i].id, stages[i + 1].id, flow, links[i]?.[2], links[i]?.[3] ?? `${stages[i].label} feeds ${stages[i + 1].label}.`);
    for (const [from, to, label, why] of links.slice(chain ? stages.length - 1 : 0)) b.link(from, to, flow, label, why ?? `${from} to ${to}.`);
  };

  const docs = d.services.includes('DocumentDB');
  if (d.ai.includes('RAG')) {
    const embed = modelByName(d.embeddingModel);
    addScenario('rag', 'Retrieval-augmented generation', 'rag', [
      { id: 'rag.sources', label: 'Data sources', sub: 'Enterprise content', glyph: 'docs' },
      { id: 'rag.ingest', label: 'Ingestion', sub: 'Chunking & enrichment', glyph: 'pipeline' },
      { id: 'rag.embed', label: 'Embeddings', sub: d.embeddingModel, glyph: 'model', support: embed?.support ?? 'Unknown', note: embed?.supportNote },
      { id: 'rag.vector', label: 'Vector storage', sub: docs ? 'DocumentDB (selected)' : 'Product to be validated', glyph: 'database', icon: docs ? 'storage.svg' : undefined, support: 'Requires validation' },
      { id: 'rag.retrieve', label: 'Retrieval', sub: 'Grounding context', glyph: 'search', support: 'Requires validation' },
    ], true, [
      ['rag.sources', 'rag.ingest', 'Documents'], ['rag.ingest', 'rag.embed', 'Chunks'], ['rag.embed', 'rag.vector', 'Vectors'], ['rag.vector', 'rag.retrieve', 'Candidates'],
      ['rag.retrieve', 'ai.model', 'Grounding context', 'Retrieved passages are added to the model prompt for inference.'],
      ['ai.app', 'rag.retrieve', 'Query', 'The application sends the user query to retrieval.'],
    ]);
  }
  if (d.ai.includes('Agentic AI')) {
    addScenario('agent', 'Agentic AI', 'agent', [
      { id: 'agent.orch', label: 'Agent orchestration', sub: 'Plans and calls tools', glyph: 'agent', support: PREVIEW, note: 'Agent capabilities are preview/planned; confirm release availability.' },
      { id: 'agent.tools', label: 'Tools / MCP', sub: 'Enterprise actions', glyph: 'tools', support: PREVIEW, note: 'Tool and MCP integrations are preview/planned; confirm release availability.' },
    ], false, [
      ['agent.orch', 'agent.tools', 'Tool calls', 'The orchestrator invokes tools and MCP servers.'],
      ['ai.app', 'agent.orch', 'Tasks', 'The application submits tasks to the agent.'],
      ['agent.orch', 'ai.model', 'Reasoning requests', 'The agent uses the model for planning and reasoning.'],
    ]);
  }
  if (d.ai.includes('Document intelligence')) {
    addScenario('doc', 'Document intelligence', 'aipipeline', [
      { id: 'doc.source', label: 'Documents', sub: 'Forms, contracts, scans', glyph: 'docs' },
      { id: 'doc.extract', label: 'Extraction & parsing', sub: 'Component to be validated', glyph: 'pipeline', support: 'Unknown', note: 'No supported local extraction service is loaded in this catalog.' },
    ], true, [
      ['doc.source', 'doc.extract', 'Files'],
      ['doc.extract', 'ai.model', 'Content', 'Extracted content is interpreted by the model.'],
      ['doc.extract', 'rag.ingest', 'Shared ingestion', 'Extracted content can feed the RAG ingestion pipeline.'],
    ]);
  }
  if (d.ai.includes('Computer vision')) {
    addScenario('cv', 'Computer vision', 'aipipeline', [
      { id: 'cv.input', label: 'Images / video', sub: 'Cameras and uploads', glyph: 'docs' },
      { id: 'cv.model', label: 'Vision model', sub: 'Model to be selected', glyph: 'model', support: 'Unknown', note: 'No vision model is loaded in this catalog; support is unknown.' },
    ], true, [
      ['cv.input', 'cv.model', 'Frames'], ['ai.runtime', 'cv.model', 'Serves', 'The runtime serves the vision model.'], ['cv.model', 'ai.app', 'Detections', 'Results return to the application.'],
    ]);
  }
  if (d.ai.includes('Speech')) {
    const sp = modelByName(d.speechModel);
    addScenario('speech', 'Speech', 'aipipeline', [
      { id: 'sp.input', label: 'Audio input', sub: 'Calls and recordings', glyph: 'docs' },
      { id: 'sp.model', label: d.speechModel, sub: 'Speech model', glyph: 'model', support: sp?.support ?? 'Unknown', note: sp?.supportNote },
    ], true, [
      ['sp.input', 'sp.model', 'Audio'], ['ai.runtime', 'sp.model', 'Serves', 'The runtime serves the speech model.'], ['sp.model', 'ai.app', 'Transcripts', 'Transcripts return to the application.'],
    ]);
  }
  if (d.ai.includes('Fine-tuning')) {
    addScenario('ft', 'Fine-tuning', 'aipipeline', [
      { id: 'ft.data', label: 'Training data', sub: 'Curated datasets', glyph: 'docs' },
      { id: 'ft.job', label: 'Fine-tuning job', sub: 'Adapter tuning', glyph: 'pipeline', support: 'Requires validation' },
      { id: 'ft.eval', label: 'Evaluation', sub: 'Quality gates', glyph: 'chart' },
    ], true, [
      ['ft.data', 'ft.job', 'Dataset'], ['ft.job', 'ft.eval', 'Candidate'],
      ['ft.eval', 'ai.model', 'Deploy tuned model', 'An approved tuned model is deployed for inference.'], ['ft.job', 'phys.gpu', 'GPU compute', 'Tuning jobs consume GPU capacity.'],
    ]);
  }
  if (d.ai.includes('Training')) {
    addScenario('train', 'Training', 'aipipeline', [
      { id: 'tr.data', label: 'Training dataset', sub: 'Large-scale data', glyph: 'docs' },
      { id: 'tr.job', label: 'Distributed training', sub: 'Multi-GPU job', glyph: 'pipeline', support: 'Unknown', note: 'Training on Azure Local is not verified by this designer.' },
      { id: 'tr.ckpt', label: 'Checkpoints', sub: 'Artifacts and storage', glyph: 'database' },
    ], true, [
      ['tr.data', 'tr.job', 'Dataset'], ['tr.job', 'tr.ckpt', 'Checkpoints'],
      ['tr.ckpt', 'ai.model', 'Publish model', 'Trained artifacts are published for inference.'], ['tr.job', 'phys.gpu', 'GPU compute', 'Training consumes GPU capacity.'],
    ]);
  }
  if (d.ai.includes('GPU-as-a-Service')) {
    addScenario('gpuaas', 'GPU-as-a-Service', 'aipipeline', [
      { id: 'gaas.orch', label: 'Partner orchestration', sub: 'Self-service and scheduling', glyph: 'pipeline', support: 'Requires validation' },
      { id: 'gaas.quota', label: 'Quotas & metering', sub: 'Usage accounting', glyph: 'chart' },
      { id: 'gaas.alloc', label: 'Tenant GPU allocation', sub: 'GPU pools per tenant', glyph: 'gpu' },
    ], true, [
      ['gaas.orch', 'gaas.quota', 'Policies'], ['gaas.quota', 'gaas.alloc', 'Allocations'],
      ['gaas.alloc', 'phys.gpu', 'Allocates GPUs', 'GPU capacity is allocated to tenants from the physical GPU pool.'],
      ['ten.tenants', 'gaas.alloc', 'GPU requests', 'Tenants request GPU capacity.'],
    ]);
  }

  if (scenarioGroups.length) {
    const maxStages = Math.max(...b.nodes.filter((n) => scenarioGroups.includes(n.id)).map((n) => Number(n.meta?.stages ?? 0)));
    b.frame('ai.scenarios', { kind: 'frame', layer: 'ai', parentId: 'g.ai', label: '', layout: { dir: 'grid', cols: maxStages <= 3 ? 2 : 1, gap: 10, pad: 0 } });
  }
}
