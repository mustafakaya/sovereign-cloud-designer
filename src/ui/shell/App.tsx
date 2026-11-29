import { FluentProvider, webLightTheme, type Theme } from '@fluentui/react-components';
import { useUi } from '../../state/uiStore';
import { useArchitecture } from '../../state/useArchitecture';
import { ArchitectureCanvas } from '../canvas/ArchitectureCanvas';
import { ConfigPanel } from '../config/ConfigPanel';
import { Inspector } from '../inspector/Inspector';
import { SummaryDialog } from './SummaryDialog';
import { TopBar } from './TopBar';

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
  const inspectorOpen = useUi((s) => s.inspectorOpen);
  const { selection } = useArchitecture();
  const showInspector = !!selection && inspectorOpen;
  return (
    <div className={`workspace${leftOpen ? '' : ' left-closed'}${showInspector ? ' with-inspector' : ''}`}>
      {leftOpen && (
        <aside className="left" aria-label="Design configuration">
          <ConfigPanel />
        </aside>
      )}
      <main className="center">
        <ArchitectureCanvas />
      </main>
      {showInspector && <Inspector />}
    </div>
  );
}

export function App() {
  return (
    <FluentProvider theme={theme} className="app-root">
      <TopBar />
      <Workspace />
      <SummaryDialog />
    </FluentProvider>
  );
}
