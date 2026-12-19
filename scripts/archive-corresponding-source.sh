#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_OFFLINE="${ROOT_DIR}/dist-offline"
WORK_DIR="${ROOT_DIR}/.ketcher-upstream/corresponding-source-staging"

KETCHER_TAG="v3.21.0"
INDIGO_TAG="indigo-1.49.0"

KETCHER_URL="https://github.com/epam/ketcher/archive/refs/tags/${KETCHER_TAG}.tar.gz"
INDIGO_URL="https://github.com/epam/Indigo/archive/refs/tags/${INDIGO_TAG}.tar.gz"

OUT_TARBALL="${DIST_OFFLINE}/ketcher-3.21.0-indigo-corresponding-source.tar.gz"

mkdir -p "${DIST_OFFLINE}"
rm -rf "${WORK_DIR}"
mkdir -p "${WORK_DIR}/ketcher-3.21.0-indigo-corresponding-source"

STAGE="${WORK_DIR}/ketcher-3.21.0-indigo-corresponding-source"

echo "[archive-source] Downloading pinned EPAM Ketcher source (${KETCHER_TAG})..."
curl -fSL --retry 3 --retry-delay 2 "${KETCHER_URL}" -o "${STAGE}/epam-ketcher-${KETCHER_TAG}.tar.gz"
gzip -t "${STAGE}/epam-ketcher-${KETCHER_TAG}.tar.gz"

echo "[archive-source] Downloading pinned EPAM Indigo source (${INDIGO_TAG})..."
curl -fSL --retry 3 --retry-delay 2 "${INDIGO_URL}" -o "${STAGE}/epam-Indigo-${INDIGO_TAG}.tar.gz"
gzip -t "${STAGE}/epam-Indigo-${INDIGO_TAG}.tar.gz"

KETCHER_SHA256="$(sha256sum "${STAGE}/epam-ketcher-${KETCHER_TAG}.tar.gz" | awk '{print $1}')"
INDIGO_SHA256="$(sha256sum "${STAGE}/epam-Indigo-${INDIGO_TAG}.tar.gz" | awk '{print $1}')"

cp "${ROOT_DIR}/LICENSE" "${STAGE}/LICENSE"
cp "${ROOT_DIR}/NOTICE" "${STAGE}/NOTICE"
if [[ -f "${DIST_OFFLINE}/THIRD_PARTY_LICENSES.txt" ]]; then
  cp "${DIST_OFFLINE}/THIRD_PARTY_LICENSES.txt" "${STAGE}/THIRD_PARTY_LICENSES.txt"
elif [[ -f "${ROOT_DIR}/.ketcher-upstream/generated/THIRD_PARTY_LICENSES.txt" ]]; then
  cp "${ROOT_DIR}/.ketcher-upstream/generated/THIRD_PARTY_LICENSES.txt" "${STAGE}/THIRD_PARTY_LICENSES.txt"
fi

RELEASE_VERSION="${SVGUEST_RELEASE_VERSION:-3.21.0-r3}"

cat > "${STAGE}/CORRESPONDING_SOURCE_MANIFEST.txt" <<EOF
svguest_ketcher Corresponding Source Archive
============================================
Release Version: ${RELEASE_VERSION}
Generated At:    $(date -u +"%Y-%m-%dT%H:%M:%SZ")
Repository:      https://github.com/JieqiangHe/svguest_ketcher

Pinned Upstream Source Tarballs:
1. EPAM Ketcher ${KETCHER_TAG}
   URL:    ${KETCHER_URL}
   File:   epam-ketcher-${KETCHER_TAG}.tar.gz
   SHA256: ${KETCHER_SHA256}

2. EPAM Indigo ${INDIGO_TAG}
   URL:    ${INDIGO_URL}
   File:   epam-Indigo-${INDIGO_TAG}.tar.gz
   SHA256: ${INDIGO_SHA256}

Rebuild Instructions (Multi-Language KETCHER_MULTI_LANGUAGE_BUILD=true):
  Extract epam-ketcher-${KETCHER_TAG}.tar.gz and build packages/ketcher-core,
  packages/ketcher-react, and packages/ketcher-macromolecules with
  KETCHER_MULTI_LANGUAGE_BUILD=true (as automated in scripts/build-ketcher-i18n.mjs).
EOF

cp "${STAGE}/CORRESPONDING_SOURCE_MANIFEST.txt" "${DIST_OFFLINE}/CORRESPONDING_SOURCE_MANIFEST.txt"

echo "[archive-source] Packaging ${OUT_TARBALL}..."
tar -czf "${OUT_TARBALL}" -C "${WORK_DIR}" "ketcher-3.21.0-indigo-corresponding-source"
rm -rf "${WORK_DIR}"

OUT_BYTES="$(wc -c < "${OUT_TARBALL}")"
OUT_SHA256="$(sha256sum "${OUT_TARBALL}" | awk '{print $1}')"
echo "[archive-source] Created ${OUT_TARBALL} (${OUT_BYTES} bytes, sha256=${OUT_SHA256})"
echo "[archive-source] Manifest written to ${DIST_OFFLINE}/CORRESPONDING_SOURCE_MANIFEST.txt"
