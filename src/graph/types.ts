import type { Status } from '../domain/catalog/services';

export type LayerId = 'site' | 'control' | 'connectivity' | 'ai' | 'services' | 'tenancy' | 'platform' | 'physical' | 'secondary';
export type ScenarioId = 'overview' | 'ai' | 'tenancy' | 'infrastructure' | 'security' | 'dr';
export type FlowId = 'management' | 'governance' | 'workload' | 'storage' | 'inference' | 'rag' | 'agent' | 'aipipeline' | 'tenancy' | 'replication';
export type RenderType = 'group' | 'frame' | 'chip' | 'stack' | 'tenants';
export type StackTile = 'workload' | 'dr' | 'mgmt' | 'gpu' | 'storage';
export type Glyph =
  | 'app' | 'api' | 'cpu' | 'model' | 'gpu' | 'database' | 'docs' | 'pipeline' | 'switch' | 'user' | 'lock' | 'cloud' | 'agent' | 'tools' | 'search' | 'chart' | 'rack' | 'boundary';

export interface LayoutSpec {
  dir: 'row' | 'column' | 'grid';
  cols?: number;
  gap?: number;
  pad?: number;
  /** Center leaf children on the cross axis (default) or pack them at the start. */
  align?: 'start' | 'center';
  /** Main-axis packing of rows that have no growing children (default: centered). */
  justify?: 'start' | 'center';
}

export interface ArchNode {
  requirementIds?: string[];
  id: string;
  render: RenderType;
  /** Semantic kind used by the inspector registry. */
  kind: string;
  layer: LayerId;
  parentId?: string;
  label: string;
  sublabel?: string;
  icon?: string;
  glyph?: Glyph;
  support?: Status;
  supportNote?: string;
  count?: number | null;
  tile?: StackTile;
  badges?: string[];
  /** Scenarios in which this node is emphasised in addition to its layer. */
  focusIn?: ScenarioId[];
  layout?: LayoutSpec;
  grow?: number;
  /** Layer heads can be collapsed by the user. */
  collapsible?: boolean;
  /** Free-form facts for the inspector. */
  meta?: Record<string, string | number | boolean | null>;
}

export interface ArchEdge {
  requirementIds?: string[];
  id: string;
  source: string;
  target: string;
  flow: FlowId;
  label?: string;
  explanation: string;
  /** Always render the label, even when the flow is not highlighted. */
  alwaysLabel?: boolean;
}

export interface FlowDef {
  id: FlowId;
  label: string;
  description: string;
  color: string;
  edgeIds: string[];
}

export interface ArchGraph {
  nodes: ArchNode[];
  edges: ArchEdge[];
  flows: FlowDef[];
  /** Changes only when nodes or edges are added/removed/reparented, so layouts can be cached. */
  structureKey: string;
  /** Ids the builders expose for cross-contributor links and tests. */
  anchors: { platform: string; compute: string[]; storage: string[]; gpu: string | null; model: string | null };
}

export const FLOW_META: Record<FlowId, { label: string; description: string; color: string }> = {
  management: { label: 'Management', description: 'Management plane to Azure Local.', color: '#0f6cbd' },
  governance: { label: 'Identity & governance', description: 'Identity, policy, security and update relationships.', color: '#7a5bc7' },
  workload: { label: 'Workloads', description: 'Applications to VMs / Kubernetes to compute and storage.', color: '#2d8a5f' },
  storage: { label: 'Storage & network', description: 'Storage and network relationships inside the physical layer.', color: '#4f6bed' },
  inference: { label: 'AI inference', description: 'Application to model-serving endpoint to runtime to GPU infrastructure.', color: '#c2410c' },
  rag: { label: 'RAG', description: 'Data sources to ingestion to embeddings to retrieval to model inference.', color: '#b4348f' },
  agent: { label: 'Agentic AI', description: 'Agent orchestration, tools / MCP and model inference.', color: '#a05a00' },
  aipipeline: { label: 'AI pipelines', description: 'Document, vision, speech, fine-tuning, training and GPU-as-a-Service pipelines.', color: '#0e7490' },
  tenancy: { label: 'Multi-tenancy', description: 'Operator to private zone to capacity pool to capacity slice to tenant workloads.', color: '#6b46c1' },
  replication: { label: 'Disaster recovery', description: 'Primary datacenter replicating to the secondary datacenter.', color: '#c4314b' },
};
