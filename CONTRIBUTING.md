# Contributing & Development Workflow

Thank you for your interest in inspecting or contributing to **SysPulse**!

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the live-reloading native Tauri environment:
   ```bash
   npm run tauri dev
   ```

## Pre-Commit Quality Gates

Every change should pass both frontend and Rust checks with **zero warnings**:

```bash
# TypeScript strict check + Vite bundle
npm run build

# Rust linter + unit test suite
cd src-tauri
cargo clippy -- -D warnings
cargo test
```

## Commit Style

Follow [Conventional Commits](https://www.conventionalcommits.org/):
- `feat(scope): ...` — new user-facing capability
- `fix(scope): ...` — bug fix
- `refactor(scope): ...` — internal code restructuring without behavior change
- `test(scope): ...` — new or expanded automated tests
- `docs(scope): ...` — documentation updates