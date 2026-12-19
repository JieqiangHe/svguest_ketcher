# svguest_ketcher

On-demand chemical and macromolecular drawing module for [svguest](https://www.svguest.online), also accessible standalone at [ketcher.svguest.online](https://ketcher.svguest.online).

## Usage

- **Online**: Loaded automatically on demand inside [svguest](https://www.svguest.online), or open [ketcher.svguest.online](https://ketcher.svguest.online) directly.
- **Offline**: Download `svguest_ketcher.plugin.js` from [Releases](../../releases/latest) and import it once in svguest, or place it next to `app.html` for local `file://` use.

## Capabilities

- **Small molecules and reactions**: 2D sketching, Quick Load (`SMILES`, `InChI`, `Molfile`, name, or CAS with built-in offline biochemical lookup), layout, stereochemistry, and formula calculation.
- **Biological macromolecules**: RNA, DNA, peptides, antisense duplexes, and `FASTA` / `IDT` / `HELM` editing with Monomer or Chemical Structure SVG output.
- **3D molecular preview**: Built-in `Miew` 3D viewer in both online and single-file offline builds.
- **Vector SVG round-trip**: Clean Indigo Cairo vector SVG export with lossless `data-ket` re-editing and bilingual (`en` / `zh-CN`) interface.

## Development & Integration

See [docs/INTEGRATION.md](docs/INTEGRATION.md) for the `postMessage` RPC protocol, offline `.plugin.js` loader, dual-origin deployment, local build, and release workflow.

## License & Credits

Licensed under [Apache-2.0](LICENSE). Independent integration for svguest, not affiliated with or endorsed by EPAM Systems, Inc.

Thanks to EPAM Life Sciences for open-sourcing Ketcher, Indigo, Miew, and Cairo integration. Full third-party notices are in [NOTICE](NOTICE); corresponding upstream source archives are published on [GitHub Releases](../../releases).
