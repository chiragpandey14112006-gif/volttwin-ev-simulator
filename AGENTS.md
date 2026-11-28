# VoltTwin EV Simulator — Engineering Constitution

Standing architectural, visual, and verification rules for all development steps in `volttwin-ev-simulator`.

## 1. System Architecture
- **Strict Backend / Frontend Separation**:
  - `/backend`: Python 3.13, FastAPI, Pydantic v2, NumPy, SciPy, XGBoost, scikit-learn, pytest.
    - `app/core`: configuration, simulation clock, state containers.
    - `app/physics`: vehicle dynamics, powertrain, regenerative braking, and 16-module battery electro-thermal ODEs.
    - `app/ml`: offline/online thermal risk & degradation inference models (XGBoost / scikit-learn).
    - `app/api`: FastAPI application factory, WebSocket streaming hub, Pydantic schemas matching `shared/telemetry_contract.json`.
    - `app/routes`: HTTP REST control & diagnostic endpoints and WebSocket telemetry endpoints.
  - `/frontend`: Vite, React, TypeScript (`strict: true`), Tailwind CSS, pure `three` (no `@react-three/fiber` wrappers) encapsulated inside a decoupled engine class under `src/engine`.
    - `src/engine`: Three.js scene lifecycle, camera rig, lighting, procedural CAD/battery pack visuals, and imperative telemetry binding.
    - `src/components`: stateless/controlled CAD instrument panels and fault controls.
    - `src/hooks`: WebSocket telemetry client and simulation control hooks.
    - `src/types`: TypeScript interfaces synchronized with `shared/telemetry_contract.json`.
    - `src/styles`: Tailwind CSS entry point and automotive HIL design tokens.
  - `/shared`: `telemetry_contract.json` is the single source of truth for the 20 Hz (50 ms) WebSocket telemetry payload.

## 2. Zero AI-Slop / Anti-Vibe-Code Policy
- **Banned Aesthetics**:
  - Never use purple or neon gradients, glassmorphism blur cards (`backdrop-blur`), emoji characters in the UI, marketing buzzwords, or decorative animations.
- **Automotive CAD / HIL Test-Bench Visual Language**:
  - Matte graphite surfaces: `#0B0E11` (chassis background), `#12161C` (panel surface), `#171C24` (elevated instrument surface).
  - Hairline 1px structural borders: `#222933`.
  - Numeric readouts: tabular monospace (`tabular-nums`).
  - Strict semantic signal colours only:
    - `#38BDF8`: nominal / regenerative state
    - `#F59E0B`: thermal warning
    - `#EF4444`: thermal critical / active fault
    - `#E6EDF3`: primary text
    - `#8B949E`: secondary labels
- **Physical Data Integrity**:
  - Never fake telemetry with `Math.random()` or hardcoded mock loops.
  - Every displayed metric must originate from the physical simulation state or trained ML inference.
- **Code Hygiene**:
  - Never write verbose banner comments (`// === SECTION ===`), obvious inline comments, `any` types in TypeScript, or unimplemented `TODO` stubs.

## 3. Verification Discipline
- Every development step must end with executed terminal checks (`pytest`, `tsc --noEmit`, or `vite build`) showing **0 errors** before reporting completion.
- All backend imports and tests must run inside the project `.venv`.
- All frontend typechecks and production builds must pass cleanly before handoff.
