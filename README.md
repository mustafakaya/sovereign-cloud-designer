# Sovereign Private Cloud Designer

An interactive architecture design studio for sovereign cloud on Azure Local. Users define requirements on the left, see the generated architecture on a graph canvas in the centre, and inspect any component on the right.

```
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build
npm test           # unit tests (Vitest)
npm run e2e        # browser tests (Playwright; builds and serves the app on :4173)
```

First-time browser tests need `npx playwright install chromium`.

## Published app

<https://mustafakaya.github.io/sovereign-cloud-designer/>

Pushes to `main` or `master` run the GitHub Pages workflow: install locked dependencies, run unit tests, build with the project URL base path, and deploy `dist`. The workflow can also be run manually from the repository's Actions tab. In Settings > Pages, the build source must be **GitHub Actions**.

## How it works

One design model drives everything. Nothing on the canvas is a hard-coded visual state.

```
Design (Zod schema, persisted)
   ├─ calculate()      sizing, GPU plan, tier-based host estimate src/domain/sizing.ts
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
- Component inspectors include a short About section explaining what the component is and its role, separately from supportability. The selected Azure region appears in the management-plane header and as an inspectable region card inside that layer; the connectivity layer only shows the outbound path.
- In disconnected mode, the local management plane sits inside the sovereign datacenter. A hosting relationship shows the local control plane running on dedicated management nodes, sized separately from workload nodes; the three-node minimum remains a reference assumption requiring validation.
- Defender for Cloud is shown only in connected diagrams. A retained Defender selection in a disconnected saved design still produces an unavailable-service finding, but no Defender component is drawn inside the local management plane.

### Why a deterministic layout instead of ELK

The plan considered ELK.js. The architecture has a fixed vertical hierarchy, genuinely different rack layouts and short left-to-right pipelines. A small nested box layout reproduces that exactly, is stable between renders, runs synchronously and avoids a ~1.4 MB dependency. Long relationships (management, governance, AI-to-GPU, replication) are routed through gutters beside the datacenter so they do not cut through the layers.

### State

- `designStore` (Zustand): the design, persisted to `localStorage` under `spcd-v12`. Saved designs from v7 and v11 are migrated field by field (`src/domain/persistence.ts`). Invalid values are dropped individually.
- `uiStore`: scenario, selection, layer overrides, open panels.

Project name is always visible at the top of the design configuration. Connectivity starts expanded; other sections start collapsed. The former sovereignty requirement switches are no longer shown because they did not directly change the architecture or sizing. Their saved-design fields remain compatible, and existing requirement flags still contribute validation findings and recommendations; they do not establish compliance.

**Workloads** is the only place to configure Azure Local VMs and Kubernetes (AKS), including their mode-specific availability. A VM count above zero adds VMs to the diagram and sizing; zero removes them. **Include Kubernetes (AKS)** controls both AKS presence and its sizing demand. These platforms no longer have separate checkboxes under **Services**. Older saved files still load, but VM/AKS entries in their service lists no longer override workload settings. In multi-site mode, VM profiles and Kubernetes groups determine presence at each cluster independently.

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

The infrastructure, GPU and DR formulas are ported from the previous engine and covered by parity tests against the old implementation (`tests/fixtures/legacy-engine.ts`). Commercial formulas now use the tier-based pricing described below instead of the legacy flat-rate assumption. The service availability matrix, validation findings, OEM qualification, rack-aware rules (8 nodes, RTT ≤ 1 ms), multi-rack rules and benchmark-based GPU sizing are all still in place.

## Commercial model

Host rates are a USD snapshot of the [Azure Local pricing page](https://azure.microsoft.com/en-us/pricing/details/azure-local/), checked on 2026-11-29, not a live price feed or a quote. The tier updates automatically with operating mode, topology and the **External storage attached** Infrastructure toggle:

- **L1:** connected hyperconverged without external storage, $10/physical core/month.
- **L2:** connected multi-rack, disaggregated, or hyperconverged with external storage, $20.10/physical core/month.
- **L3:** disconnected operations with a local control plane. Contact your account representative and enter the quoted USD/core/month rate.
- Rack-aware pricing classification is not explicitly assigned by this model; confirm it with your representative and enter a quote.

Eligible Azure Hybrid Benefit waives the L1 host fee only; it is not applied for L2 or L3. An OEM licence covers the L1 host fee, but the pricing page specifies a $10/core/month fee when external storage is attached to hyperconverged deployments. Prescriptive multi-rack/disaggregated OEM agreements require confirmation instead of assuming that exception applies. OEM purchase costs are separate.

**Manual quote** can override connected rates. A blank quoted rate is unknown, not zero: monthly host cost, annual recurring cost and TCO remain `null` in exports and show **Quote required** in the UI. Known costs excluding the host fee are shown separately. Enter zero only for an explicit fee waiver. Old designs with the previous default $10 assumption migrate to automatic pricing; custom rates migrate to manual quotes.

Estimates apply the rate and discount to modeled physical cores, including recovery and disconnected management nodes; confirm which cores your agreement bills. They are steady-state estimates and do not deduct the 60-day registration trial or external-storage trial. Hardware, guest OS licensing and networking charges must be budgeted separately. AKS is included for Azure Local 2402 and later; the optional Windows Server guest subscription is listed at $23.30/core/month but is not automatically included.

The hyperconverged external-storage toggle adds a supplemental SAN and fabric to the diagram while retaining Storage Spaces Direct. It does not redistribute workload demand or size/cost the SAN; validate its capacity, bill of materials and eligibility separately.

## Accuracy and limitations

- Product supportability that is not verified stays `Unknown` or `Requires validation`.
- GPU quantities are only asserted for models with a published NVIDIA A10 benchmark: Phi-3.5-mini-instruct, Phi-4-mini-instruct, Phi-4-mini-reasoning, Mistral-7B-Instruct-v0.2 and gpt-oss-20b ([source](https://learn.microsoft.com/en-us/azure/azure-sovereign-clouds/private/foundry-local/reference-models)). Everything else leaves the GPU count unverified.
- Runtime and GPU memory are loaded only for those five models. Parameter counts for other catalog entries are model-card sizes shown for orientation. Check the [Foundry Local catalog](https://aka.ms/FL_Models) for availability.
- OEM/model/configuration IDs can match a dated official catalog snapshot. Matching is not hardware certification: exact components, firmware, topology and deployment eligibility require OEM confirmation.
- Rack-aware, multi-rack and multi-tenancy rules are carried over from the previous version and are not re-verified against current product documentation.
- Azure regions and outbound connectivity options come from Microsoft Learn ([system requirements](https://learn.microsoft.com/azure/azure-local/concepts/system-requirements-23h2#azure-requirements), [network considerations](https://learn.microsoft.com/azure/azure-local/plan/cloud-deployment-network-considerations), [multi-rack overview](https://learn.microsoft.com/azure/azure-local/multi-rack/multi-rack-overview)). The lists live in `src/domain/catalog/connectivity.ts`; re-check them against the documentation when releases change.
- Pricing uses published USD host tiers or a manual quote, with editable cost assumptions. It is not an agreement-specific price quote.

## OEM catalog selection

In **OEM**, choose a manufacturer, search/select a catalog model, then select its hardware configuration. Solution and configuration IDs are filled automatically. The same controls are available in the component inspector and apply to the selected cluster in multi-site designs. Hardware sizing inputs are not overwritten.

Results distinguish **Catalog matched**, **Not found** and **Incomplete** from individual capability results: **Listed**, **Not listed**, **Unknown** or **Not required**. A missing entry in a dated snapshot is not proof that hardware is unsupported. Manual model/ID entry remains available for existing or uncatalogued designs. Older saved designs load with no configuration selected; select one before relying on configuration-specific results.

Checks use configuration-level topology, disconnected-operation and GPU-model metadata. They do not infer management-cluster eligibility from a generic disconnected-operation flag; missing explicit management-role metadata remains **Unknown**. Rack-aware/multi-rack eligibility and exact hardware/firmware/BOM approval remain engineering/OEM checks. Published cluster ranges are displayed, not used to silently change the requested sizing.

The app searches a local, schema-validated snapshot and sends no design data to the catalog. The checked date and official model link are shown. Snapshots older than 14 days (or with invalid future timestamps) generate a warning.

`npm run catalog:refresh` refreshes `src/domain/catalog/oem-catalog.json` using Node.js 22.6+ with TypeScript stripping. It retrieves active catalog models, validates complete pagination and configuration IDs, and saves only factual identifiers/names, qualification generation and capability metadata. It does not copy product descriptions, images or hardware specifications. The checked-in snapshot supports offline local builds.

The GitHub Pages workflow refreshes the snapshot before tests/build on every deployment and every Monday at 06:00 UTC. Refreshed build snapshots are deployed without automatic repository commits. A refresh/schema/network failure fails the workflow explicitly and leaves the last deployed site unchanged; it is not treated as a successful validation.

The refresh uses the public catalog website's own JSON search endpoint. This is not a verified, supported public API contract and may change; review access terms and maintain the adapter accordingly. No browser CORS workaround or separate API backend is required. A catalog match never certifies the complete design or its workloads.

## Import RFI/RFP: AI Solution Architect

**Disabled by default and hidden from the menu.** The implementation is retained for later evaluation. Regular **Import design** JSON and manual design functionality remain available. To re-enable explicitly, set `VITE_ENABLE_RFP_IMPORT=true` in the frontend environment and restart/rebuild Vite. RFI/RFP browser tests run only with that flag enabled; the default browser suite verifies the entry is hidden.

Use **Import RFI/RFP** to extract documents and generate an **unsized conceptual architecture** with an approved language-model backend. This is general-purpose: application modernization, ERP/CRM, integration, analytics, infrastructure, edge/IoT, AI and mixed projects are supported by the proposal contract. Projects are not automatically forced into sovereign cloud, Azure Local or GPU infrastructure. The existing **Import design** action also opens saved proposal JSON.

Local document extraction requires no model. **AI generation requires the separately configured backend below**; a static GitHub Pages deployment alone cannot generate with a language model. There is no keyword-based fallback presented as AI, and IDE Copilot models are not application APIs. MCP is not required.

### Document-to-architecture generation

1. Select PDF, DOCX, XLSX, or UTF-8 TXT documents.
2. Read extraction coverage and warnings. Review original documents for drawings, scanned pages, complex tables, tracked changes, and other content the parser cannot interpret reliably.
3. In **step 2: AI architecture & analysis**, enter the backend access token, check the configured model/destination, optionally add instructions, and explicitly authorize processing of the extracted text. This token is not the model API key.
4. Choose **Generate architecture proposal**. The model proposes project name/context, objectives, source-linked requirements, use cases, constraints, components, directed connections, protocol/security/data-flow details, design rationale/alternatives, assumptions, questions, risks and delivery phases. Only AI use cases have model/retrieval/evaluation/safeguard details.
5. Inspect the connected diagram and select components/connections for details. Review **Document**, **Proposed** and **Unknown** classifications and source citations. Source IDs, references and connectivity are checked mechanically; semantic correctness and completeness still require human review. Review flags are not compliance certification.
6. Add review instructions and authorize a new request to **Refine architecture proposal**. A failed, cancelled or invalid response leaves the existing proposal unchanged. Each valid revision resets review status.
7. **Open generated architecture** for the full workspace. Export proposal JSON, XLSX, SVG or a printable report/browser Save as PDF. Proposal JSON reopens through **Import design**, with review status reset.

Capacity numbers are not a prerequisite for a conceptual design. Proposals are deliberately **not sized**: they retain explicit numeric requirements and list missing inputs instead of inventing server/GPU quantities, prices or benchmarks. They are separate from the saved infrastructure design and do not silently overwrite it or automatically convert arbitrary application architectures into Azure Local deployments.

### Configure the AI backend

The backend uses Node.js 22.9+ (Node.js 22 LTS is recommended), native HTTP/fetch and server-only credentials. It supports Azure OpenAI deployment chat completions (`2024-10-21`) and OpenAI-compatible `/v1/chat/completions` endpoints. Choose a deployment that supports JSON-object output and a sufficiently large context/output budget; not every Foundry model endpoint is protocol-compatible.

1. Copy `.env.architect.example` to `.env.architect` (ignored by Git).
2. Set `ARCHITECT_PROVIDER`, `ARCHITECT_ENDPOINT`, `ARCHITECT_MODEL` and `ARCHITECT_MODEL_KEY` to an approved endpoint, deployment/model and credential. Azure uses the resource root; OpenAI-compatible endpoints use the API base including `/v1`.
3. Generate a random backend access token of at least 32 characters and put it in `ARCHITECT_API_TOKEN`. For example: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Never put model keys or this token in `VITE_*` variables.
4. Run `npm run dev:api` in one terminal and `npm run dev` in another. Vite proxies `/api/architect` to `127.0.0.1:8787`. Enter the backend token in the document workspace. It stays in component memory, not browser storage or exports.

`npm run build:api` builds the Node server; `npm run start:api` loads `.env.architect` and starts it. No model connection is bundled or activated by default. Configuration errors stop startup or are shown explicitly; documents are not sent just because a backend connection is checked.

Defaults are loopback-only binding, explicit allowed browser origins, bearer authentication, one active generation, 20 generations/hour per server process, a 150-second timeout, 2 MiB request/response budgets and 180,000 input characters including refinement context. Oversized input is rejected without silent truncation. The server validates graph/source references before returning output and follows no model-endpoint redirects. Cancellation aborts the upstream request; it cannot guarantee the provider stops billing or processing immediately.

For hosted use, run the API behind a managed HTTPS reverse proxy and set `VITE_ARCHITECT_API_URL` at frontend build time to the approved API base ending `/api/architect`, with `ARCHITECT_ORIGINS` set to exact frontend origins. Public static hosting is not an authenticated document service. The included bearer-token server is a **single-user/local integration**, not enterprise multi-user authorization: add enterprise identity, tenant/document authorization, managed secrets/identity, distributed quotas, operational monitoring and reviewed retention controls before organizational deployment. CORS is not authentication. Never expose the loopback server directly to the internet.

### Optional detailed infrastructure sizing

Steps 3-6 retain the separate local rules-based Azure Local sizing workflow: review and accept extracted statements, configure named sites and VM/Kubernetes/AI groups, select mapping destinations, approve each input/assumption, then generate the shared infrastructure canvas and compliance/export results. This does not substitute for AI proposal generation.

Local rules do not provide general semantic interpretation. Extracted statements and suggested mappings require human review. Confidence describes rule/extraction certainty, not product support or compliance. Unavailable services remain findings; drawing a multi-active-site topology does not establish Azure Local replication or failover support.

### Multi-site and mixed workloads

**Switch to multi-site planning** (top of the design panel) is optional. Use it when you need several sites, each with its own workloads and hardware. Your current inputs become the first site, and the switch cannot be reversed for that design (use Reset to start over).

In multi-site mode the panel keeps the same sections, inputs, units and help as single-site mode, plus a **Site being edited** selector at the top. Every section applies to the selected site only:

- **Workloads** shows the familiar VM inputs (VMs, vCPU / VM, RAM / VM, Disk / VM, growth, vCPU : core) and Kubernetes (vCPU, RAM, persistent storage). Workloads are sized at that site only and are never copied to another site.
- **Different VM or Kubernetes profiles** are an optional advanced setting, for example database versus application VMs. Their demand is summed.
- **Manage sites** holds Add site, Remove site, site name and role. A new site copies the selected site's settings, including connectivity, infrastructure, commercial settings and any retained sovereignty requirement flags, but starts with no workloads and no recovery allocation. Multiple clusters per site are an advanced setting there.
- **BCDR** configures recovery per source site: the target site, recovery capacity (% of the source site's demand), replication, RPO, RTO and bandwidth. Recovery is added on top of the target site's own workloads, so the same workloads must not also be entered at the recovery site.

Under the hood each site holds clusters with VM, Kubernetes and independent AI serving groups, and sizing uses the same engine as single-site designs.

CPU demand applies each group's growth and vCPU-to-core ratio; memory and storage sum without averaging VM profiles. Kubernetes persistent storage is in GB. Hyperconverged/disaggregated demand exceeding one cluster is distributed across estimated clusters, with failure reserves applied per cluster; the node distribution is included in summaries and spreadsheets. Rack totals cover workload nodes, not management/GPU-pool rack placement. Rack-aware and prescriptive multi-rack rules still require engineering validation. Cluster layer headers collapse independently across sites.

Recovery allocations add an approved percentage of the source profile's active CPU, memory and storage demand to the target, before node rounding and reserves. They do not recursively replicate recovery copies or automatically include AI recovery. Place recovery AI groups explicitly. Cyclic and same-site DR allocations are rejected. RPO/RTO and bandwidth remain targets, not a replication simulation.

AI groups use independent dedicated GPU server pools. Published A10 references remain limited to the exact loaded models and concurrency range. Chat inference benchmarks are not used to size training, fine-tuning, vision, speech or GPU-as-a-Service; those scenarios require explicit manual counts and workload-specific validation. Unknown GPU quantities leave total GPU/server capacity and host pricing incomplete; shown core counts and hardware costs are known subtotals, not a full bill of materials. Shared GPU pools, training performance, KV-cache sizing, and other unbenchmarked capabilities need separate validation.

### Privacy and persistence

- Extraction and rules-based review are local. AI generation sends the explicitly consented extracted text, filenames, warnings, instructions and previous proposal (when refining) through the configured backend to its model provider. Verify the destination, authorization and provider retention policies before sending customer information. Raw document binaries are not sent to the model.
- The frontend and included backend do not persist document/proposal content or log prompts, credentials or upstream response bodies. This does not establish a model provider's retention policy. Uploaded documents, extracted sources, requirements, evidence and imported designs stay in application memory; imported inspector/configuration edits bypass browser persistence.
- The previous saved manual design is retained. **Restore manual** returns to it without saving import content.
- Refreshing loses an imported session. Export deliberately if it must be retained. Solution JSON and review JSON can contain confidential excerpts; raw document binaries are not included.
- Reopen exported packages through **Import design**. Extended/imported designs reopen memory-only. Source requirements are restored; saved evidence must be reviewed again and sizing/mapping confirmations must be renewed.
- General architecture proposals use a separate `architecture-proposal` JSON package with source blocks and model/generation metadata. Reopening or regenerating resets the local review flag. No access tokens or model credentials are exported.
- JSON reopening is limited to 25 MiB. A large document set can produce an export above this limit: it remains downloadable but cannot be reopened here. Re-import the original documents in smaller sets; do not split a solution JSON file manually.
- Clearing the session terminates processing and releases application references. It is not a promise of forensic memory erasure, protection from browser extensions, or shared-device confidentiality.

### Extraction limits and dependencies

Admission limits are 20 files, 25 MiB/file and 100 MiB total. Per-document processing budgets are 64 MiB expanded Office content, 5,000 ZIP entries, 500 PDF pages, 100,000 spreadsheet cells, 2 million extracted characters, and 60 seconds in a cancellable worker. These are safety/admission limits, not guaranteed performance envelopes. A failed file/set is reported rather than silently truncated.

PDF.js extracts PDF text; scanned/image-only pages are explicitly flagged **OCR unavailable**. DOCX headings, paragraphs and table separators use bounded OOXML extraction with `fflate` and `fast-xml-parser`; DOCX page numbers are not invented. ExcelJS reads worksheet/cell values and exports workbooks; formulas, external links and macros are not executed. Cached spreadsheet results can be stale. Review original drawings, merged cells and embedded objects.

The parsers are lazy-loaded inside ES-module workers, with PDF worker assets bundled for relative GitHub Pages deployment. ExcelJS's UUID dependency is overridden to a patched compatible CommonJS-capable release. Keep this override covered by spreadsheet import/export tests when upgrading dependencies.

### Compliance and exports

Compliance states are **Compliant (validated)**, **Partially compliant**, **Non-compliant**, **Requires validation**, and **Insufficient information**. A mapping or local catalog availability label is not sufficient evidence. Reviewer-attested evidence is bound to the exact requirement and configuration; edits invalidate applicability. This client-side review is not an independent certification authority.

OEM verification still uses the intentionally empty reviewed local catalog. User-entered hardware and evidence uploads never automatically become Microsoft-certified configurations. Validate exact CPU/memory/storage/NIC/GPU/software configuration and release applicability with the official catalog and engineering.

Exports include:

- Version 13 solution JSON with sites/workloads, requirements, source blocks, approved inputs, sizing, findings, evidence and compliance. Legacy v12 designs remain importable.
- XLSX requirements/compliance matrices, per-profile sizing, findings and assumptions.
- Standalone SVG generated from the actual graph/layout, with bundled icon images.
- **Export Visio** in the designer toolbar downloads an editable `.vsdx` of the current scenario, layer expansion/collapse and site scope (choose All sites to include the complete multi-site design). Native component shapes, editable text, nested site/layer groups, glued connectors and embedded icon pictures are generated locally; no design is sent to a converter. Visio 2013 or later is required. Rendering and connector rerouting can differ from the browser. Sizing, interactive controls and edits do not synchronize back to the designer; retain the JSON export for reopening here.
- A printable HTML solution report with requirements, architecture, infrastructure/GPU sizing, sovereignty findings, evidence, assumptions and open questions. Choose **Print / Save as PDF** in the report window; this is browser printing, not a direct PDF-generation service.
- Unsized review/source JSON before architecture generation.

### Remaining limitations

OCR, visual interpretation of embedded diagrams, live catalog verification, automatic capacity mapping from arbitrary proposals and multi-user enterprise document access remain outside this release. The model is not given web/MCP tools; product facts are not automatically checked against current documentation. Prompt instructions and runtime schemas reduce, but do not eliminate, hallucinations or document prompt-injection risks. Review the original sources and every proposed decision.

Run `npm test`, `npm run build`, `npm run build:api`, and `npm run e2e`. Tests cover the manual workflow, synthetic parsers, mappings, sizing, memory-only state, evidence, generic proposal validation, authenticated HTTP/model boundaries, and browser generation/refinement with a mocked backend. Mocked tests do not establish live model quality; verify with an approved deployment and explicit document-processing consent. No real customer documents are committed as fixtures.

## Reference experience

The single-screen, scenario-selector layout was inspired by <https://shaunjacob.github.io/azure-local-experience/>. That repository has no licence file, so no code or assets were reused.
