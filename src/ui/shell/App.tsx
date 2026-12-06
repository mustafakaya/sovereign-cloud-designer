import { FluentProvider, webLightTheme, type Theme } from '@fluentui/react-components';
import { useUi } from '../../state/uiStore';
import { useArchitecture } from '../../state/useArchitecture';
import { ArchitectureCanvas } from '../canvas/ArchitectureCanvas';
import { ConfigPanel } from '../config/ConfigPanel';
import { Inspector } from '../inspector/Inspector';
import { SummaryDialog } from './SummaryDialog';
import { TopBar } from './TopBar';
import { lazy, Suspense } from 'react';
const ImportWorkspace = lazy(() => import('../import/ImportWorkspace').then((module) => ({ default: module.ImportWorkspace })));
const ProposalArchitecture = lazy(() => import('../import/ProposalArchitecture').then((module) => ({ default: module.ProposalArchitecture })));
import { useImport } from '../../state/importStore';
import { RFP_IMPORT_ENABLED } from '../../features';

const theme: Theme = {
  ...webLightTheme,
  colorBrandBackground: '#0f6cbd',
  colorBrandBackgroundHover: '#115ea3',
  colorBrandBackgroundPressed: '#0f548c',
  colorBrandForeground1: '#0f6cbd',
  colorBrandStroke1: '#0f6cbd',
  fontFamilyBase: "'Segoe UI Variable', 'Segoe UI', system-ui, -apple-system, sans-serif",
};

function Workspace() {
  const leftOpen = useUi((s) => s.leftOpen);
  const setLeftOpen = useUi((s) => s.setLeftOpen);
  const inspectorOpen = useUi((s) => s.inspectorOpen);
  const { selection } = useArchitecture();
  const proposalVisible = useImport((s) => s.proposalVisible && !!s.proposal);
  const showInspector = !!selection && inspectorOpen;
  if (RFP_IMPORT_ENABLED && proposalVisible) return <main className="proposal-full-workspace"><Suspense fallback={<p role="status">Loading proposal diagram...</p>}><ProposalArchitecture /></Suspense></main>;
  return (
    <div className={`workspace${leftOpen ? '' : ' left-closed'}${showInspector ? ' with-inspector' : ''}`}>
      {leftOpen && (
        <aside className="left" aria-label="Design configuration">
          <div className="left-head">
            <strong>Design configuration</strong>
            <button type="button" className="btn sm" onClick={() => setLeftOpen(false)} aria-label="Hide design panel" title="Hide design panel" data-testid="hide-left">
              ‹ Hide
            </button>
          </div>
          <ConfigPanel />
        </aside>
      )}
      <main className="center">
        <ArchitectureCanvas />
        {!leftOpen && (
          <button type="button" className="left-tab" onClick={() => setLeftOpen(true)} aria-label="Show design panel" title="Show design panel" data-testid="show-left">
            › Design
          </button>
        )}
      </main>
      {showInspector && <Inspector />}
    </div>
  );
}

export function App() {
  return (
    <FluentProvider theme={theme} className="app-root" applyStylesToPortals={false}>
      <TopBar />
      <Workspace />
      <SummaryDialog />
      {RFP_IMPORT_ENABLED && <Suspense fallback={<div role="status">Loading document workspace...</div>}><ImportWorkspace /></Suspense>}
    </FluentProvider>
  );
}
