fn main() {
    tauri_build::build();

    #[cfg(all(windows, target_env = "gnu", target_arch = "x86_64"))]
    gnu_windows_fallbacks();
}

/// Rust's bundled `rust-mingw` ships a stub `windres.exe` that writes an empty
/// 140-byte `libresource.a` when full MinGW is not installed. Detect that stub
/// output and emit a minimal COFF `.rsrc` object with the Common Controls v6
/// SxS manifest so `ComCtl32.dll` v6 (`TaskDialogIndirect`) resolves at launch,
/// and mirror `WebView2Loader.dll` into `deps/` so `cargo test` runs cleanly.
#[cfg(all(windows, target_env = "gnu", target_arch = "x86_64"))]
fn gnu_windows_fallbacks() {
    use std::{env, fs, path::PathBuf};

    let Ok(out_dir) = env::var("OUT_DIR").map(PathBuf::from) else {
        return;
    };

    // Copy WebView2Loader.dll from target/<profile>/ into target/<profile>/deps/
    // so unit-test executables find it without modifying PATH.
    if let Some(profile_dir) = out_dir.ancestors().nth(3) {
        let dll = profile_dir.join("WebView2Loader.dll");
        let deps_dll = profile_dir.join("deps").join("WebView2Loader.dll");
        if dll.is_file() && !deps_dll.is_file() {
            let _ = fs::copy(&dll, &deps_dll);
        }
    }

    let lib_res = out_dir.join("libresource.a");
    let is_stub = fs::metadata(&lib_res).map_or(true, |m| m.len() <= 140);
    if !is_stub {
        return;
    }

    let manifest_obj = out_dir.join("syspulse_manifest.o");
    if fs::write(&manifest_obj, build_x64_manifest_coff()).is_ok() {
        println!("cargo:rustc-link-arg={}", manifest_obj.display());
    }
}

#[cfg(all(windows, target_env = "gnu", target_arch = "x86_64"))]
fn build_x64_manifest_coff() -> Vec<u8> {
    const MANIFEST: &[u8] = br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <dependency>
    <dependentAssembly>
      <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*" />
    </dependentAssembly>
  </dependency>
</assembly>
"#;

    let xml_offset: u32 = 88;
    let padded_xml_len = (MANIFEST.len() + 7) & !7;
    let rsrc_size = xml_offset as usize + padded_xml_len;

    let mut rsrc = Vec::with_capacity(rsrc_size);
    // Level 1: Type = RT_MANIFEST (24) -> subdir at offset 24
    rsrc.extend_from_slice(&[0u8; 14]);
    rsrc.extend_from_slice(&1u16.to_le_bytes());
    rsrc.extend_from_slice(&24u32.to_le_bytes());
    rsrc.extend_from_slice(&0x8000_0018u32.to_le_bytes());
    // Level 2: ID = 1 -> subdir at offset 48
    rsrc.extend_from_slice(&[0u8; 14]);
    rsrc.extend_from_slice(&1u16.to_le_bytes());
    rsrc.extend_from_slice(&1u32.to_le_bytes());
    rsrc.extend_from_slice(&0x8000_0030u32.to_le_bytes());
    // Level 3: Lang = 0x0409 -> data entry at offset 72
    rsrc.extend_from_slice(&[0u8; 14]);
    rsrc.extend_from_slice(&1u16.to_le_bytes());
    rsrc.extend_from_slice(&0x0409u32.to_le_bytes());
    rsrc.extend_from_slice(&72u32.to_le_bytes());
    // IMAGE_RESOURCE_DATA_ENTRY (offset 72..88)
    rsrc.extend_from_slice(&xml_offset.to_le_bytes()); // relocated by ADDR32NB(.rsrc)
    rsrc.extend_from_slice(&(MANIFEST.len() as u32).to_le_bytes());
    rsrc.extend_from_slice(&65001u32.to_le_bytes());
    rsrc.extend_from_slice(&0u32.to_le_bytes());
    // Manifest payload + padding
    rsrc.extend_from_slice(MANIFEST);
    rsrc.resize(rsrc_size, 0);

    let raw_ptr: u32 = 60; // 20-byte COFF header + 40-byte section header
    let reloc_ptr: u32 = raw_ptr + rsrc_size as u32;
    let symtab_ptr: u32 = reloc_ptr + 10; // 1 x 10-byte COFF relocation

    let mut coff = Vec::with_capacity(symtab_ptr as usize + 22);
    // IMAGE_FILE_HEADER (20 bytes)
    coff.extend_from_slice(&0x8664u16.to_le_bytes()); // IMAGE_FILE_MACHINE_AMD64
    coff.extend_from_slice(&1u16.to_le_bytes()); // NumberOfSections
    coff.extend_from_slice(&0u32.to_le_bytes()); // TimeDateStamp
    coff.extend_from_slice(&symtab_ptr.to_le_bytes());
    coff.extend_from_slice(&1u32.to_le_bytes()); // NumberOfSymbols
    coff.extend_from_slice(&0u16.to_le_bytes()); // SizeOfOptionalHeader
    coff.extend_from_slice(&0u16.to_le_bytes()); // Characteristics

    // IMAGE_SECTION_HEADER `.rsrc` (40 bytes)
    coff.extend_from_slice(b".rsrc\0\0\0");
    coff.extend_from_slice(&0u32.to_le_bytes()); // VirtualSize
    coff.extend_from_slice(&0u32.to_le_bytes()); // VirtualAddress
    coff.extend_from_slice(&(rsrc_size as u32).to_le_bytes());
    coff.extend_from_slice(&raw_ptr.to_le_bytes());
    coff.extend_from_slice(&reloc_ptr.to_le_bytes());
    coff.extend_from_slice(&0u32.to_le_bytes()); // PointerToLinenumbers
    coff.extend_from_slice(&1u16.to_le_bytes()); // NumberOfRelocations
    coff.extend_from_slice(&0u16.to_le_bytes()); // NumberOfLinenumbers
    coff.extend_from_slice(&0x4000_0040u32.to_le_bytes()); // INITIALIZED_DATA | MEM_READ

    // Section data
    coff.extend_from_slice(&rsrc);

    // IMAGE_RELOCATION (10 bytes): OffsetToData (72) += RVA(.rsrc)
    coff.extend_from_slice(&72u32.to_le_bytes());
    coff.extend_from_slice(&0u32.to_le_bytes()); // Symbol 0 (.rsrc)
    coff.extend_from_slice(&0x0003u16.to_le_bytes()); // IMAGE_REL_AMD64_ADDR32NB

    // IMAGE_SYMBOL (18 bytes) + empty string table (4 bytes)
    coff.extend_from_slice(b".rsrc\0\0\0");
    coff.extend_from_slice(&0u32.to_le_bytes()); // Value
    coff.extend_from_slice(&1i16.to_le_bytes()); // SectionNumber = 1
    coff.extend_from_slice(&0u16.to_le_bytes()); // Type
    coff.push(3); // IMAGE_SYM_CLASS_STATIC
    coff.push(0); // NumberOfAuxSymbols
    coff.extend_from_slice(&4u32.to_le_bytes()); // String table size

    coff
}