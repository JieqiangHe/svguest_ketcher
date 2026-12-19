# svguest_ketcher

[![License](https://img.shields.io/github/license/JieqiangHe/svguest_ketcher)](LICENSE)
[![Latest Release](https://img.shields.io/github/v/release/JieqiangHe/svguest_ketcher)](https://github.com/JieqiangHe/svguest_ketcher/releases/latest)
[![GitHub Pages](https://img.shields.io/badge/pages-online-blue)](https://jieqianghe.github.io/svguest_ketcher/v3.21/)

An independent, on-demand Ketcher molecular and macromolecular drawing companion plugin for [svguest](https://github.com/JieqiangHe/svguest) (`www.svguest.online`). Runs entirely in the browser via sandboxed WebAssembly — no backend required.

**Live: https://jieqianghe.github.io/svguest_ketcher/v3.21/** · [Releases](https://github.com/JieqiangHe/svguest_ketcher/releases/latest) · [svguest](https://www.svguest.online)

## Usage

- **Online**: Loaded automatically on demand inside [svguest](https://www.svguest.online) from the hosted static build ([GitHub Pages mirror](https://jieqianghe.github.io/svguest_ketcher/v3.21/)).
- **Offline**: Download `svguest_ketcher.plugin.js` from [GitHub Releases](https://github.com/JieqiangHe/svguest_ketcher/releases/latest) and import it into `svguest` for zero-network, single-file offline editing.

## Capabilities

- **Small molecules & reactions**: full 2D structure sketching, Quick Paste (`SMILES`, `InChI`, `Molfile`, `KET`), Clean Up, Layout, Aromatize, CIP R/S & E/Z, and MW/Formula calculation.
- **Biological macromolecules**: RNA, DNA, peptides, antisense duplexes, `FASTA` / `IDT` / `HELM` import, and tight-cropped Monomer/Ribbon or Chemical Structure SVG export.
- **3D molecular viewer**: interactive `Miew` 3D preview in both online and offline builds.
- **Publication SVG & bilingual UI**: Indigo WebAssembly Cairo SVG renderer with ACS proportions, open-source font stack (`Arimo, 'Liberation Sans', sans-serif`), and English / Simplified Chinese (`zh-CN`) interface.

## Documentation

See [`docs/INTEGRATION.md`](docs/INTEGRATION.md) for the `postMessage` RPC contract, `.plugin.js` offline loader interface, repository layout, local build/Playwright commands, and release workflow.

## License & Notice

Licensed under the **Apache License, Version 2.0** ([`LICENSE`](LICENSE)). `svguest_ketcher` is an independent integration for `svguest` and is **not affiliated with or endorsed by EPAM Systems, Inc.** (Apache-2.0 Section 6).

Upstream components include EPAM Ketcher `3.21.0`, EPAM Indigo `1.49.0` (with Cairo SVG rendering), and Miew `0.11.1`. Full attribution, modification notices, third-party production licenses, and pinned upstream Corresponding Source archives are available in [`NOTICE`](NOTICE), the embedded offline Licenses drawer, and [GitHub Releases](https://github.com/JieqiangHe/svguest_ketcher/releases).
