# UTTSBMKG-TCG

Core rules and structured design documentation for **UTTSBMKG-TCG**.

## Design Philosophy

- **Physical-First Rules**: The end target is a physical tabletop board game. A digital version will be built first for rapid prototyping and iteration, and **must strictly follow physical rules** — nothing resolves automatically behind the scenes; every rule must be executable manually with physical components (hex tiles, tokens, stackable counters, cards, player screens, and an Initiative marker).

## Document Index

| Document | Scope | Status |
| :--- | :--- | :--- |
| [ARCHITECTURE.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/ARCHITECTURE.md) | System architecture, physical-first SpacetimeDB/Angular model, state machine, repo layout | Active |
| [TECH_SPEC.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/TECH_SPEC.md) | SpacetimeDB schema, reducers, procedural hex map, LOS math, and Canvas UI spec | Active |
| [GAMEPLAY.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/GAMEPLAY.md) | Players, setup, asymmetric victory conditions, turn ("tick") structure, and rotating Initiative | Structured |
| [MAP.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/MAP.md) | Hexagonal island generation, regions, terrain passability, and line of sight | Structured |
| [UNITS.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/UNITS.md) | Tile occupancy, movement, `?` hidden groups, vision, merging, forced splitting, and local attack decks | Structured |
| [ACTION.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/ACTION.md) | Action economy, targeting, range, consumable attack cards, friendly fire, and damage resolution | Structured |
| [ECONOMY.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/ECONOMY.md) | Resources and Gold | Intentionally deferred (TBD) |

## Running with Docker Compose (Recommended)

SpacetimeDB officially supports Docker via `clockworklabs/spacetime:latest`. The compose stack starts SpacetimeDB, compiles & publishes the Rust WASM module automatically, and serves the built Angular app behind Nginx (proxying `/v1/` HTTP and WebSocket traffic to SpacetimeDB):

```bash
docker compose up --build
```

Then open **5 browser tabs/windows** at `http://localhost:8080` (each connects automatically via Nginx WebSocket proxy to `uttsbmkg-tcg`).

## Running Locally (Without Docker)

1. **Install SpacetimeDB CLI & Rust WASM target** (one-time setup):
   ```bash
   curl -sSf https://install.spacetimedb.com | sh
   rustup target add wasm32-unknown-unknown
   ```
2. **Start the local SpacetimeDB server & publish the Rust module**:
   ```bash
   spacetime start
   # In another terminal:
   cd server
   spacetime publish --project-path . uttsbmkg-tcg
   ```
   *(Optional: regenerate TypeScript bindings with `spacetime generate --lang typescript --out-dir ../client/src/app/module_bindings --project-path .`)*
3. **Run the Angular + Canvas web client**:
   ```bash
   cd client
   npm install
   npm start
   ```
   Open 5 browser tabs/windows at `http://localhost:4200` (all connecting to `ws://127.0.0.1:3000` / database `uttsbmkg-tcg`), enter usernames and pick `1 Király` + `4 Földesúr` seats to start the match.

## Intentionally Deferred Systems (TBD)

The following systems are left out of detailed specification for now and appear only as boundary placeholders in the core docs:
- **Resources & Economy** (generation, spending, bankruptcy thresholds, reputation)
- **Cities & Buildings** (`BUILDING_CARDS.md`, `Király Palotája`, barracks/restocking mechanics)
- **Objectives** (neutral recruitment/control points)
- **Exact Values & Unit Stats** (Király Death counter, unit types, `HP/unit`, `movespeed`, card stats, region biomes)

