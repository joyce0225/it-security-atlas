# Strategy 01: Decompose to Primitives

> **Core Question:** Strip away vendor buzzwords — what data flows, what process executes, and where is state stored?

## Why This Matters
Both Security Analysts and Software Engineers get slowed down by marketing labels (`Zero Trust SASE CNAPP Agentic Mesh`). Under the hood, every single modern IT technology reduces to four irreducible primitives:
1. **Bytes in Motion** (DNS -> TCP/UDP -> TLS -> HTTP/gRPC/JSON-RPC)
2. **Identity & Proof** (Password / Cookie / JWT / OAuth / X.509 / Hardware Key)
3. **Code Execution** (Ring 3 Process / Container / MicroVM / Wasm / GPU Tensor)
4. **State & Side Effects** (SQL / S3 / Vector Index / Memory / External API Mutation)

## 60-Second Decomposition Checklist
- **What process executes this?** (Runs as what OS user? Inside a container, MicroVM, or host?)
- **How does input enter?** (HTTP header, JSON body, S3 object name, retrieved RAG chunk, MCP tool description?)
- **What identity does it hold?** (User's delegated token, shared service account, IAM instance role, ambient `.env` key?)
- **What state can it read or mutate?** (Local filesystem, internal VPC, database, external internet egress?)

Once you answer those four questions, any unfamiliar technology — from Cilium eBPF to Model Context Protocol — becomes transparent.
