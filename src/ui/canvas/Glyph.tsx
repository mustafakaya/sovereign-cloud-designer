import type { Glyph } from '../../graph/types';

const paths: Record<Glyph, React.ReactNode> = {
  app: <><rect x="3" y="4" width="18" height="14" rx="2" /><path d="M3 9h18" /></>,
  api: <><path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14" /></>,
  cpu: <><rect x="7" y="7" width="10" height="10" rx="1.5" /><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" /></>,
  model: <><circle cx="12" cy="12" r="3" /><circle cx="5" cy="6" r="1.7" /><circle cx="19" cy="6" r="1.7" /><circle cx="5" cy="18" r="1.7" /><circle cx="19" cy="18" r="1.7" /><path d="M6.4 7.2l3.4 3M17.6 7.2l-3.4 3M6.4 16.8l3.4-3M17.6 16.8l-3.4-3" /></>,
  gpu: <><rect x="3" y="6" width="18" height="10" rx="1.5" /><circle cx="9" cy="11" r="2.5" /><path d="M15 9h3M15 12h3M6 19h12" /></>,
  database: <><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" /></>,
  docs: <><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4M10 12h5M10 16h5" /></>,
  pipeline: <><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /><path d="M7 12h3M14 12h3" /></>,
  switch: <><rect x="3" y="8" width="18" height="8" rx="1.5" /><path d="M7 12h.01M11 12h.01M15 12h.01M19 12h.01M12 4v4M12 16v4" /></>,
  user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.7-4 3.5-6 7-6s6.3 2 7 6" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>,
  cloud: <><path d="M7 18a4 4 0 010-8 5.5 5.5 0 0110.6 1.2A3.4 3.4 0 0117 18z" /></>,
  agent: <><rect x="5" y="8" width="14" height="10" rx="3" /><path d="M12 4v4M9 13h.01M15 13h.01M9 21h6" /></>,
  tools: <><path d="M14.5 6.5a4 4 0 00-5 5L4 17l3 3 5.5-5.5a4 4 0 005-5l-2.5 2.5-2.5-1-1-2.5z" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5 5" /></>,
  chart: <><path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6" /></>,
  rack: <><rect x="5" y="3" width="14" height="18" rx="1.5" /><path d="M5 9h14M5 15h14M8 6h.01M8 12h.01M8 18h.01" /></>,
  boundary: <><path d="M12 3l8 3v6c0 4.5-3.2 7.6-8 9-4.8-1.4-8-4.5-8-9V6z" /></>,
};

export function GlyphIcon({ name, size = 18 }: { name: Glyph; size?: number }) {
  return (
    <svg className="glyph" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
