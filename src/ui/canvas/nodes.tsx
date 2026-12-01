import { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { ArchNode } from '../../graph/types';
import type { NodeEmphasis } from '../../graph/scenarios';
import type { Status } from '../../domain/catalog/services';
import { useUi } from '../../state/uiStore';
import { GlyphIcon } from './Glyph';
import { iconUrl } from '../icons';

export interface NodeData extends Record<string, unknown> {
  node: ArchNode;
  emphasis: NodeEmphasis;
  expanded: boolean;
  selected: boolean;
  collapsed: boolean;
}
export type ArchRfNode = Node<NodeData>;

const STATUS_CLASS: Record<Status, string> = {
  Available: 'ok',
  'Preview / planned': 'preview',
  'Requires validation': 'validate',
  'Not available': 'bad',
  Unknown: 'unknown',
};

export function SupportPill({ status, compact = false }: { status: Status; compact?: boolean }) {
  return (
    <span className={`pill ${STATUS_CLASS[status]}${compact ? ' dot' : ''}`} title={`Supportability: ${status}`} data-testid="support-pill">
      <span className="pill-dot" aria-hidden="true" />
      {compact ? <span className="sr-only">{status}</span> : status}
    </span>
  );
}

const Handles = () => (
  <>
    <Handle id="t" type="source" position={Position.Top} className="hnd" isConnectable={false} />
    <Handle id="b" type="source" position={Position.Bottom} className="hnd" isConnectable={false} />
    <Handle id="l" type="source" position={Position.Left} className="hnd" isConnectable={false} />
    <Handle id="r" type="source" position={Position.Right} className="hnd" isConnectable={false} />
  </>
);

const cls = (d: NodeData, base: string) => `${base} em-${d.emphasis}${d.selected ? ' is-selected' : ''}${d.expanded ? ' is-expanded' : ''}`;

function Visual({ node, size }: { node: ArchNode; size: number }) {
  if (node.icon) return <img className="ico" src={iconUrl(node.icon)} width={size} height={size} alt="" />;
  return <span className="ico glyph-wrap"><GlyphIcon name={node.glyph ?? 'cpu'} size={size - 2} /></span>;
}

function ChipView({ data }: NodeProps<ArchRfNode>) {
  const { node } = data;
  return (
    <div className={cls(data, 'chip')} data-testid={`node-${node.id}`} data-kind={node.kind} data-emphasis={data.emphasis}>
      <Handles />
      <div className="chip-row">
        <Visual node={node} size={data.expanded ? 28 : 22} />
        <div className="chip-text">
          <div className="chip-label" title={node.label}>{node.label}</div>
          {data.expanded && node.sublabel && <div className="chip-sub">{node.sublabel}</div>}
        </div>
        {!data.expanded && node.support && <SupportPill status={node.support} compact />}
      </div>
      {data.expanded && (node.support || node.badges?.length) && (
        <div className="chip-foot">
          {node.support && <SupportPill status={node.support} />}
          {node.badges?.map((b) => <span className="badge" key={b}>{b}</span>)}
        </div>
      )}
    </div>
  );
}

function StackView({ data }: NodeProps<ArchRfNode>) {
  const { node } = data;
  const unknown = node.count === null || node.count === undefined;
  const count = node.count ?? 0;
  const tiles = Math.min(count, 12);
  return (
    <div className={cls(data, `stack tile-${node.tile ?? 'workload'}`)} data-testid={`node-${node.id}`} data-count={unknown ? 'unknown' : count} data-kind={node.kind} data-emphasis={data.emphasis}>
      <Handles />
      <div className="stack-head">
        <span className="stack-count" data-testid="stack-count">{unknown ? '?' : count}</span>
        <div className="chip-text">
          <div className="chip-label" title={node.label}>{node.label}</div>
          {data.expanded && node.sublabel && <div className="chip-sub">{node.sublabel}</div>}
        </div>
        {!data.expanded && node.support && <SupportPill status={node.support} compact />}
      </div>
      {data.expanded && (
        <>
          <div className="tiles" aria-hidden="true">
            {Array.from({ length: tiles }, (_, i) => <span className="tile" key={i}>{i + 1}</span>)}
            {count > 12 && <span className="tile more">+{count - 12}</span>}
            {count === 0 && !unknown && <span className="tile empty">none sized</span>}
            {unknown && <span className="tile empty">unverified</span>}
          </div>
          {(node.support || node.badges?.length) && (
            <div className="chip-foot">
              {node.support && <SupportPill status={node.support} />}
              {node.badges?.map((b) => <span className="badge" key={b}>{b}</span>)}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function TenantsView({ data }: NodeProps<ArchRfNode>) {
  const { node } = data;
  const count = node.count ?? 0;
  return (
    <div className={cls(data, 'stack tenants')} data-testid={`node-${node.id}`} data-count={count} data-kind={node.kind} data-emphasis={data.emphasis}>
      <Handles />
      <div className="stack-head">
        <span className="stack-count">{count}</span>
        <div className="chip-text">
          <div className="chip-label">{node.label}</div>
          {data.expanded && node.sublabel && <div className="chip-sub">{node.sublabel}</div>}
        </div>
      </div>
      {data.expanded && (
        <div className="tenant-cards" aria-hidden="true">
          {Array.from({ length: Math.min(count, 4) }, (_, i) => <span className={`tenant-card c${i % 4}`} key={i}>Tenant {i + 1}</span>)}
          {count > 4 && <span className="tenant-card more">+{count - 4} more</span>}
        </div>
      )}
    </div>
  );
}

function GroupView({ data }: NodeProps<ArchRfNode>) {
  const { node } = data;
  const setLayerMode = useUi((s) => s.setLayerMode);
  const setGroupMode = useUi((s) => s.setGroupMode);
  return (
    <div className={cls(data, `group layer-${node.layer} k-${node.kind}`)} data-testid={`node-${node.id}`} data-kind={node.kind} data-emphasis={data.emphasis}>
      <Handles />
      <div className="group-head">
        {node.badges?.includes('Sovereign boundary') && <span className="boundary" title="Sovereign boundary"><GlyphIcon name="boundary" size={14} /></span>}
        <span className="group-title">{node.label}</span>
        {node.sublabel && <span className="group-sub">{node.sublabel}</span>}
        {node.collapsible && (
          <button
            type="button"
            className="group-toggle nodrag nopan"
            aria-label={`${data.collapsed ? 'Expand' : 'Collapse'} ${node.label}`}
            aria-expanded={!data.collapsed}
            data-testid={`toggle-${node.id}`}
            onClick={(e) => {
              e.stopPropagation();
              if (node.meta?.clusterId) setGroupMode(node.id, data.collapsed ? undefined : 'collapsed');
              else setLayerMode(node.layer, data.collapsed ? undefined : 'collapsed');
            }}
          >
            {data.collapsed ? '＋' : '–'}
          </button>
        )}
      </div>
    </div>
  );
}

export const nodeTypes = {
  chip: memo(ChipView),
  stack: memo(StackView),
  tenants: memo(TenantsView),
  group: memo(GroupView),
};
