# Sovereign Private Cloud Designer

An interactive architecture design studio for sovereign private cloud on Azure Local. Users define requirements on the left, see the generated architecture on a graph canvas in the centre, and inspect any component on the right.

```
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build
npm test           # unit tests (Vitest)
npm run e2e        # browser tests (Playwright; builds and serves the app on :4173)
```

First-time browser tests need `npx playwright install chromium`.

## Published app

<https://mustafakaya.github.io/sovereign-private-cloud-designer/>

Pushes to `main` or `master` run the GitHub Pages workflow: install locked dependencies, run unit tests, build with the project URL base path, and deploy `dist`. The workflow can also be run manually from the repository's Actions tab. In Settings > Pages, the build source must be **GitHub Actions**.

## How it works

One design model drives everything. Nothing on the canvas is a hard-coded visual state.

```
Design (Zod schema, persisted)
   ├─ calculate()      sizing, GPU plan, commercial estimate      src/domain/sizing.ts
   ├─ findings()       validation + availability matrix          src/domain/validation.ts
   ├─ recommend()      suggestions (never asserts support)       src/domain/recommendations.ts
   └─ buildGraph()     nodes + directed edges + flows            src/graph/build.ts
         └─ computeView(scenario, layer overrides, selection)  emphasis, level of detail, active edges
               └─ layoutGraph()   deterministic nested layout  src/graph/layout.ts
                     └─ routeEdges()  gutter routing           src/graph/routing.ts
                           └─ React Flow canvas                src/ui/canvas
```

Every step is pure and synchronous, so a change in the left panel, the inspector or the top bar updates the canvas, KPIs and findings in the same render.

### Graph

- `src/graph/contributors/*` each add one part of the architecture: control plane (Azure region or local management plane), AI (scenario recipes), local services, tenancy, platform, physical infrastructure (one contributor branch per topology) and disaster recovery.
- Node ids are stable (for example `rag.embed`, `phys.nodes`), edges are real directed relationships with a flow, label and explanation.
- Scenarios (`Overview`, `Sovereign AI`, `Multi-tenancy`, `Infrastructure`, `Security`, `Disaster Recovery`) never change the node set. They change emphasis (focus / dim), level of detail (summary / expanded), which flows are active (animated, labelled) and where the viewport is fitted.
- Layers can be collapsed from their header; their relationships are re-routed to the layer header.
- In disconnected mode, the local management plane sits inside the sovereign datacenter. A hosting relationship shows the local control plane running on dedicated management nodes, sized separately from workload nodes; the three-node minimum remains a reference assumption requiring validation.

### Why a deterministic layout instead of ELK

The plan considered ELK.js. The architecture has a fixed vertical hierarchy, genuinely different rack layouts and short left-to-right pipelines. A small nested box layout reproduces that exactly, is stable between renders, runs synchronously and avoids a ~1.4 MB dependency. Long relationships (management, governance, AI-to-GPU, replication) are routed through gutters beside the datacenter so they do not cut through the layers.

### State

- `designStore` (Zustand): the design, persisted to `localStorage` under `spcd-v12`. Saved designs from v7 and v11 are migrated field by field (`src/domain/persistence.ts`). Invalid values are dropped individually.
- `uiStore`: scenario, selection, layer overrides, open panels.

The design configuration starts with Sovereignty and Connectivity expanded; other sections start collapsed.

Input labels have clickable `?` help buttons in both the design configuration and inspector. They explain the terms, how to choose values, calculation examples and modeling limits. Close a help bubble with its close button, Escape, or by clicking outside it.

### Source layout

```
src/domain   schema, catalogs (services, models, GPUs, OEM), sizing, validation, persistence
src/graph    graph model, builders, scenarios, layout, routing
src/state    stores and the derived architecture hook
src/ui       shell, config panel, canvas, inspector, theme
tests/       Vitest (domain parity, graph behaviour, routing, persistence)
e2e/         Playwright acceptance tests
```

## Engineering behaviour that is preserved

The sizing, GPU, DR and commercial formulas are ported from the previous engine and covered by a parity test that compares 130 designs against a copy of the old implementation (`tests/fixtures/legacy-engine.ts`). The service availability matrix, validation findings, OEM qualification, rack-aware rules (8 nodes, RTT ≤ 1 ms), multi-rack rules and benchmark-based GPU sizing are all still in place.

## Accuracy and limitations

- Product supportability that is not verified stays `Unknown` or `Requires validation`.
- GPU quantities are only asserted for models with a published NVIDIA A10 benchmark: Phi-3.5-mini-instruct, Phi-4-mini-instruct, Phi-4-mini-reasoning, Mistral-7B-Instruct-v0.2 and gpt-oss-20b ([source](https://learn.microsoft.com/en-us/azure/azure-sovereign-clouds/private/foundry-local/reference-models)). Everything else leaves the GPU count unverified.
- Runtime and GPU memory are loaded only for those five models. Parameter counts for other catalog entries are model-card sizes shown for orientation. Check the [Foundry Local catalog](https://aka.ms/FL_Models) for availability.
- OEM qualification is never inferred from user input; the local catalog of verified SKUs is intentionally empty.
- Rack-aware, multi-rack and multi-tenancy rules are carried over from the previous version and are not re-verified against current product documentation.
- Azure regions and outbound connectivity options come from Microsoft Learn ([system requirements](https://learn.microsoft.com/azure/azure-local/concepts/system-requirements-23h2#azure-requirements), [network considerations](https://learn.microsoft.com/azure/azure-local/plan/cloud-deployment-network-considerations), [multi-rack overview](https://learn.microsoft.com/azure/azure-local/multi-rack/multi-rack-overview)). The lists live in `src/domain/catalog/connectivity.ts`; re-check them against the documentation when releases change.
- Pricing is assumption-based. It is not a quote.

## Reference experience

The single-screen, scenario-selector layout was inspired by <https://shaunjacob.github.io/azure-local-experience/>. That repository has no licence file, so no code or assets were reused.
