# Cross-Platform Build & Packaging Guide

SysPulse compiles to a native machine-code binary (`~4.2 MB` on Windows x64) with embedded frontend assets—no Node.js or Chromium runtime is distributed.

---

## Release Profile Optimizations (`src-tauri/Cargo.toml`)

```toml
[profile.release]
codegen-units = 1
lto = true
opt-level = "s"
panic = "abort"
strip = true
```

- **Link-Time Optimization (`lto = true`, `codegen-units = 1`):** Enables whole-program dead-code elimination across Rust crates.
- **Size Optimization (`opt-level = "s"`, `strip = true`, `panic = "abort"`):** Strips debug symbols and unwinding tables, reducing the final binary to ~4.2 MB.

---

## Platform Commands

### Standalone Unbundled Binary (Fastest Iteration)
Produces `src-tauri/target/release/syspulse` (`.exe` on Windows) with all frontend assets embedded inside the executable:

```bash
npx tauri build --no-bundle
```

### Native OS Installers
```bash
npm run tauri build
```

- **Windows:** NSIS setup (`*-setup.exe`) and WiX `.msi` under `src-tauri/target/release/bundle/`. Works on both `x86_64-pc-windows-msvc` and `x86_64-pc-windows-gnu` (automatic COFF `.rsrc` Common-Controls v6 manifest injection in `src-tauri/build.rs`).
- **macOS:** `.app` bundle and `.dmg` disk image (`universal-apple-darwin` supported via `--target universal-apple-darwin`).
- **Linux:** `.AppImage` and `.deb` packages.