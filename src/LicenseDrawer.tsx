import React, { useMemo, useState } from 'react';
import type { HostStrings } from './i18n-host';

const RELEASES_URL = 'https://github.com/JieqiangHe/svguest_ketcher/releases';

interface ParsedNotices {
  notice: string;
  apacheLicense: string;
  thirdParty: string;
}

type AboutTab = 'notice' | 'apache' | 'thirdParty';

function parseEmbeddedNotices(): ParsedNotices {
  if (typeof document === 'undefined') {
    return { notice: '', apacheLicense: '', thirdParty: '' };
  }
  const el = document.getElementById('ketcher-oss-notices');
  const raw = (el?.textContent || '').trim();
  if (!raw || raw === '__SVGUEST_KETCHER_OSS_NOTICES__') {
    return {
      notice:
        'svguest_ketcher - Independent Apache-2.0 integration of EPAM Ketcher 3.21.0 and Indigo 1.49.0 for svguest (not affiliated with or endorsed by EPAM Systems, Inc.).',
      apacheLicense:
        'Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0)',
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
  indigoVersion: string;
}

export const LicenseDrawer: React.FC<LicenseDrawerProps> = ({
  open,
  onClose,
  strings,
  indigoVersion,
}) => {
  const [activeTab, setActiveTab] = useState<AboutTab>('notice');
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
      className="svk-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={strings.aboutTitle}
      data-testid="about-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="svk-modal-card">
        <div className="svk-modal-header">
          <div className="svk-modal-heading">
            <h2 className="svk-modal-title">{strings.aboutTitle}</h2>
            <p className="svk-modal-meta" data-testid="about-version-line">
              v{__SVGUEST_RELEASE_VERSION__} | Ketcher {__SVGUEST_KETCHER_VERSION__} | Indigo {indigoVersion} | Miew 0.11.1 | Cairo SVG
            </p>
          </div>
          <button
            type="button"
            className="svk-ctrl-btn"
            onClick={onClose}
            data-testid="about-modal-close"
          >
            {strings.aboutClose}
          </button>
        </div>

        <div className="svk-modal-summary">
          <p>{strings.aboutSummary}</p>
          <p>{strings.aboutCredits}</p>
          <p>
            {strings.aboutLicenseLine} | {strings.aboutReleasesLabel}:{' '}
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="about-releases-link"
            >
              {RELEASES_URL}
            </a>
          </p>
        </div>

        <div className="svk-modal-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'notice'}
            className={`svk-modal-tab ${activeTab === 'notice' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('notice')}
            data-testid="about-tab-notice"
          >
            {strings.aboutTabNotice}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'apache'}
            className={`svk-modal-tab ${activeTab === 'apache' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('apache')}
            data-testid="about-tab-apache"
          >
            {strings.aboutTabApache}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'thirdParty'}
            className={`svk-modal-tab ${activeTab === 'thirdParty' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('thirdParty')}
            data-testid="about-tab-third-party"
          >
            {strings.aboutTabThirdParty}
          </button>
        </div>

        <pre className="svk-modal-content" data-testid="about-modal-content">
          {activeContent}
        </pre>
      </div>
    </div>
  );
};
