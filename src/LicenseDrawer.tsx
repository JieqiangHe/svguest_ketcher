import React, { useMemo, useState } from 'react';
import type { HostStrings } from './i18n-host';

const CORRESPONDING_SOURCE_URL =
  'https://github.com/JieqiangHe/svguest_ketcher/releases';

interface ParsedNotices {
  notice: string;
  apacheLicense: string;
  thirdParty: string;
}

type DrawerTab = 'notice' | 'apache' | 'thirdParty';

function parseEmbeddedNotices(): ParsedNotices {
  if (typeof document === 'undefined') {
    return { notice: '', apacheLicense: '', thirdParty: '' };
  }
  const el = document.getElementById('ketcher-oss-notices');
  const raw = (el?.textContent || '').trim();
  if (!raw || raw === '__SVGUEST_KETCHER_OSS_NOTICES__') {
    return {
      notice:
        'svguest_ketcher — Independent Apache-2.0 sandboxed integration of EPAM Ketcher 3.21.0 & Indigo 1.49.0 for svguest (not affiliated with or endorsed by EPAM Systems, Inc.).',
      apacheLicense: 'Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0)',
      thirdParty: 'Run `npm run build` to embed generated THIRD_PARTY_LICENSES.txt.',
    };
  }

  const noticeMarker = '<<<SECTION:NOTICE>>>';
  const apacheMarker = '<<<SECTION:APACHE_LICENSE>>>';
  const thirdPartyMarker = '<<<SECTION:THIRD_PARTY_LICENSES>>>';

  const idxNotice = raw.indexOf(noticeMarker);
  const idxApache = raw.indexOf(apacheMarker);
  const idxThirdParty = raw.indexOf(thirdPartyMarker);

  if (idxNotice === -1 || idxApache === -1 || idxThirdParty === -1) {
    return {
      notice: raw,
      apacheLicense: raw,
      thirdParty: raw,
    };
  }

  return {
    notice: raw.slice(idxNotice + noticeMarker.length, idxApache).trim(),
    apacheLicense: raw
      .slice(idxApache + apacheMarker.length, idxThirdParty)
      .trim(),
    thirdParty: raw.slice(idxThirdParty + thirdPartyMarker.length).trim(),
  };
}

interface LicenseDrawerProps {
  open: boolean;
  onClose: () => void;
  strings: HostStrings;
}

export const LicenseDrawer: React.FC<LicenseDrawerProps> = ({
  open,
  onClose,
  strings,
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>('notice');
  const notices = useMemo(() => parseEmbeddedNotices(), []);

  if (!open) return null;

  const activeContent =
    activeTab === 'notice'
      ? notices.notice
      : activeTab === 'apache'
        ? notices.apacheLicense
        : notices.thirdParty;

  return (
    <div
      className="svk-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={strings.drawerTitle}
      data-testid="license-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="svk-drawer-panel">
        <div className="svk-drawer-header">
          <div className="svk-drawer-heading">
            <h2 className="svk-drawer-title">{strings.drawerTitle}</h2>
            <p className="svk-drawer-subtitle">{strings.drawerSubtitle}</p>
          </div>
          <button
            type="button"
            className="svk-btn svk-btn-ghost"
            onClick={onClose}
            data-testid="license-drawer-close"
          >
            {strings.drawerClose}
          </button>
        </div>

        <div className="svk-drawer-source-bar">
          <span>{strings.drawerCorrespondingSource}:</span>{' '}
          <a
            href={CORRESPONDING_SOURCE_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            {CORRESPONDING_SOURCE_URL}
          </a>
        </div>

        <div className="svk-drawer-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'notice'}
            className={`svk-drawer-tab ${activeTab === 'notice' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('notice')}
            data-testid="license-tab-notice"
          >
            {strings.drawerTabNotice}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'apache'}
            className={`svk-drawer-tab ${activeTab === 'apache' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('apache')}
            data-testid="license-tab-apache"
          >
            {strings.drawerTabApache}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'thirdParty'}
            className={`svk-drawer-tab ${activeTab === 'thirdParty' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('thirdParty')}
            data-testid="license-tab-third-party"
          >
            {strings.drawerTabThirdParty}
          </button>
        </div>

        <pre className="svk-drawer-content" data-testid="license-drawer-content">
          {activeContent}
        </pre>
      </div>
    </div>
  );
};
