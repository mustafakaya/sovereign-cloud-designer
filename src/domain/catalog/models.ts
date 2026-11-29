import type { AiScenario, ModelCategory } from '../design';
import type { Status } from './services';

export const MODEL_SOURCE = 'https://learn.microsoft.com/en-us/azure/azure-sovereign-clouds/private/foundry-local/reference-models';
export const MODEL_CATALOG_URL = 'https://aka.ms/FL_Models';

export interface ModelSpec {
  name: string;
  category: ModelCategory;
  bestFor: string;
  scenarios: AiScenario[];
  /** Free text. 'Unknown' when no verified figure is loaded. */
  params: string;
  runtime: 'vLLM' | 'Unknown';
  /** Required GPU memory in GB on the benchmarked GPU; null when not loaded. */
  gpuMemoryGb: number | null;
  /** Availability in the Foundry Local catalog as far as it has been verified against documentation. */
  availability: 'Listed in Foundry Local vLLM reference' | 'Not verified – check Foundry Local catalog';
  support: Status;
  supportNote: string;
}

const verified = 'Benchmarked on NVIDIA A10 per Microsoft Learn; other GPUs require validation.';
const unverified = 'Availability, runtime and GPU memory are not verified for this model. Check the Foundry Local catalog.';

const m = (
  name: string,
  category: ModelCategory,
  bestFor: string,
  scenarios: AiScenario[],
  params: string,
  extra: Partial<ModelSpec> = {},
): ModelSpec => ({
  name,
  category,
  bestFor,
  scenarios,
  params,
  runtime: 'Unknown',
  gpuMemoryGb: null,
  availability: 'Not verified – check Foundry Local catalog',
  support: 'Unknown',
  supportNote: unverified,
  ...extra,
});

const v = (runtimeMem: number, note = verified): Partial<ModelSpec> => ({
  runtime: 'vLLM',
  gpuMemoryGb: runtimeMem,
  availability: 'Listed in Foundry Local vLLM reference',
  support: 'Available',
  supportNote: note,
});

const chat: AiScenario[] = ['Enterprise assistant', 'RAG', 'Agentic AI', 'Document intelligence'];

export const models: ModelSpec[] = [
  m('Phi-4-mini-instruct', 'SLM', 'On-device assistants; small private chat', chat, '3.8B', v(7.806)),
  m('Phi-3.5-mini-instruct', 'SLM', 'Lightweight local inference', chat, '3.8B', v(8.428)),
  m('Mistral-7B-Instruct-v0.2', 'SLM', 'General chat and Q&A', chat, '7B', v(15.64)),
  m('Qwen3 0.6B–4B', 'SLM', 'Small-footprint assistants', chat, '0.6B–4B'),
  m('SmolLM3-3B', 'SLM', 'Compact chat', chat, '3B'),
  m('Phi-4', 'LLM', 'Enterprise copilots', chat, '14B'),
  m('gpt-oss-20b', 'LLM', 'Agents and Q&A', chat, '21B (3.6B active)', v(14.793, `${verified} Documented as natively accelerated on Blackwell (CC 10.0) or higher.`)),
  m('gpt-oss-120b', 'LLM', 'Larger reasoning workloads', chat, '117B'),
  m('DeepSeek-V3.2', 'LLM', 'Advanced generation', chat, 'Unknown'),
  m('Phi-4-mini-reasoning', 'Reasoning', 'Math and analysis on small GPUs', ['Agentic AI', 'Enterprise assistant'], '3.8B', v(7.806)),
  m('Phi-4-reasoning', 'Reasoning', 'Math and analysis', ['Agentic AI', 'Enterprise assistant'], '14B'),
  m('DeepSeek-R1 Distill', 'Reasoning', 'Reasoning and analysis', ['Agentic AI'], 'Unknown'),
  m('Qwen2.5-Coder', 'Reasoning', 'Code generation', ['Agentic AI', 'Enterprise assistant'], 'Unknown'),
  m('Whisper', 'Speech', 'Transcription', ['Speech'], 'Unknown'),
  m('Nemotron Speech', 'Speech', 'Speech processing', ['Speech'], 'Unknown'),
  m('Voxtral', 'Speech', 'Speech and audio', ['Speech'], 'Unknown'),
  m('Qwen3-Embedding', 'Embeddings', 'RAG and semantic search', ['RAG', 'Document intelligence'], 'Unknown'),
  m('Nemotron-3-Embed', 'Embeddings', 'Document retrieval', ['RAG', 'Document intelligence'], 'Unknown'),
  m('Mistral Shieldstral 3B', 'Guardrails', 'Content safety', ['Enterprise assistant', 'Agentic AI'], '3B'),
  m('IBM Granite Guardian 2B', 'Guardrails', 'Safety classification', ['Enterprise assistant', 'Agentic AI'], '2B'),
];

export const modelByName = (name: string): ModelSpec | undefined => models.find((x) => x.name === name);
export const modelsIn = (category: ModelCategory): ModelSpec[] => models.filter((x) => x.category === category);

export interface Benchmark {
  gpu: 'NVIDIA A10';
  gpuMemoryGb: number;
  throughput: Record<1 | 2 | 4 | 8, number>;
}

/** Published NVIDIA A10 output-throughput samples (tokens/s by maximal concurrency). */
export const benchmarks: Record<string, Benchmark> = {
  'Phi-3.5-mini-instruct': { gpu: 'NVIDIA A10', gpuMemoryGb: 8.428, throughput: { 1: 55.61, 2: 104.01, 4: 180.48, 8: 341.75 } },
  'Phi-4-mini-instruct': { gpu: 'NVIDIA A10', gpuMemoryGb: 7.806, throughput: { 1: 49.96, 2: 93.78, 4: 126.83, 8: 196.12 } },
  'Phi-4-mini-reasoning': { gpu: 'NVIDIA A10', gpuMemoryGb: 7.806, throughput: { 1: 49.92, 2: 91.54, 4: 169.38, 8: 244.84 } },
  'Mistral-7B-Instruct-v0.2': { gpu: 'NVIDIA A10', gpuMemoryGb: 15.64, throughput: { 1: 30.34, 2: 58.22, 4: 111.96, 8: 182.04 } },
  'gpt-oss-20b': { gpu: 'NVIDIA A10', gpuMemoryGb: 14.793, throughput: { 1: 97.54, 2: 147.96, 4: 227.53, 8: 354.41 } },
};
