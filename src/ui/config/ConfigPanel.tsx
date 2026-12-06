import { toSolution } from '../../domain/solution';
import { useDesign } from '../../state/designStore';
import { useArchitecture } from '../../state/useArchitecture';
import { SectionAccordion } from './sections';
import { SolutionEditor } from './SolutionEditor';
import { TextField } from './fields';

export function ConfigPanel() {
  const design = useDesign((s) => s.design);
  const patch = useDesign((s) => s.patch);
  const { issues } = useArchitecture();
  if (design.solution) return <div className="config" data-testid="config-panel"><TextField k="project" label="Project name" /><SolutionEditor /></div>;
  return (
    <div className="config" data-testid="config-panel">
      <TextField k="project" label="Project name" />
      <div className="multisite-entry">
        <button type="button" className="btn sm" data-testid="enable-multisite" onClick={() => patch({ solution: toSolution(design) })}>Switch to multi-site planning</button>
        <small className="hint">Optional. Plan several sites, each with its own workloads and hardware. Your current inputs become the first site. This cannot be switched back for this design; use Reset to start over.</small>
      </div>
      <SectionAccordion issues={issues} />
    </div>
  );
}
