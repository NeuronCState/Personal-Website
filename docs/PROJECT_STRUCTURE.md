# Project Structure (2026-02, refreshed)

## Top-level directories

- `apps/`: core application code
  - `apps/frontend/`: Vite frontend
  - `apps/go-server/`: Go API and gateway
  - `apps/inference/`: Python inference service (model loaders + pipeline)
- `assets/`: model weights and static assets
  - `assets/models/`: active model files (single source of truth)
  - `assets/weights_legacy/`: legacy / migration-only weights
- `runtime/`: runtime outputs and temporary files
  - `runtime/uploads/`, `runtime/logs/`, `runtime/tmp/`, `runtime/instance/`
- `scripts/`: operations, benchmark, verification, and maintenance scripts
- `docs/`: project and operations documentation
- `nas_storage/`: NAS data mount/cache area
- `instance/`: local DB snapshots / backups
- `lib/`: local utility/vendor Python packages and vendored sources
  - `lib/rife_source/`: vendored upstream RIFE source code

## Root-level files (kept minimal)

- Infra and startup: `start.sh`, `caddy.json`, `caddy-with-alidns`
- Project metadata: `README.md`, `requirements.txt`, `.vscode/`
- Utilities: `count_lines.py`

## Current structure rules

1. Model weights must only exist under `assets/models/**`.
2. Runtime-generated files must only exist under `runtime/**`.
3. New app/business code must go under `apps/**`.
4. Avoid placing large binary files directly in project root.
5. Temporary diagnostics/scripts should be cleaned or moved into `scripts/`.
