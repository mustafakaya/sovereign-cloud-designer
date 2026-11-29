# Sovereign Private Cloud Designer v11

Extract the project, open `v10` in VS Code and run `npm install` then `npm run dev`.

Changes:
- Local services now appear above multi-tenancy, followed by the explicit Azure Local platform layer and physical infrastructure.
- Multi-tenancy reuses the single connected/disconnected control plane above the datacenter; no duplicate plane is rendered.
- AI rendering is scenario-driven. RAG, agents, speech, vision, fine-tuning and GPU-as-a-Service add only relevant blocks.
- Model category selector includes SLM, LLM, reasoning, speech, embeddings and guardrails with a "best for" description.

Limitations: Model suggestions are illustrative and do not establish Foundry Local catalog availability, supported runtimes or GPU compatibility. GPU estimates remain benchmark-based only for the explicitly supported reference combination. OEM qualification and pricing remain planning assumptions. The source package includes icons supplied by the user.
