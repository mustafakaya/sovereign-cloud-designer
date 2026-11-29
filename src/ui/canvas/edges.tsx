import { memo } from 'react';
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type Edge, type EdgeProps } from '@xyflow/react';
import type { EdgeEmphasis } from '../../graph/scenarios';
import type { FlowId } from '../../graph/types';
import { labelPoint, roundedPath, type Pt } from '../../graph/routing';

export interface FlowEdgeData extends Record<string, unknown> {
  flow: FlowId;
  color: string;
  label?: string;
  showLabel: boolean;
  emphasis: EdgeEmphasis;
  selected: boolean;
  points?: Pt[];
  labelAt?: Pt;
}
export type ArchRfEdge = Edge<FlowEdgeData, 'flow'>;

function FlowEdgeView({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd }: EdgeProps<ArchRfEdge>) {
  const d = data!;
  let path: string;
  let labelX: number;
  let labelY: number;
  if (d.points) {
    path = roundedPath(d.points);
    ({ x: labelX, y: labelY } = d.labelAt ?? labelPoint(d.points));
  } else {
    [path, labelX, labelY] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 14, offset: 18 });
  }
  const active = d.emphasis === 'active';
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        interactionWidth={18}
        className={`flow-edge em-${d.emphasis}${active ? ' animated' : ''}${d.selected ? ' is-selected' : ''}`}
        style={{ stroke: d.color, strokeWidth: active ? 2.6 : 1.6 }}
      />
      {d.showLabel && d.label && (
        <EdgeLabelRenderer>
          <div
            className={`edge-label em-${d.emphasis}`}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, borderColor: d.color, color: d.color }}
            data-testid={`edge-label-${id}`}
          >
            {d.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const edgeTypes = { flow: memo(FlowEdgeView) };
