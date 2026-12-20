// Config plugin: hardens the Android release surface.
//
// - Disables Android Auto Backup / cloud backup / device-transfer extraction.
// - Restricts cleartext HTTP to the loopback host only (localhost + 127.0.0.1)
//   via a Network Security Config; everything else must use HTTPS.
// - Declares the Termux package in <queries> so the app can detect and launch
//   Termux on Android 11+ package-visibility rules.
//
// Apply this plugin after expo-build-properties so its manifest attributes win.
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const NETWORK_SECURITY_CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">localhost</domain>
        <domain includeSubdomains="false">127.0.0.1</domain>
    </domain-config>
</network-security-config>
`;

const EXCLUDED_DOMAINS = `
            <exclude domain="root" path="." />
            <exclude domain="file" path="." />
            <exclude domain="database" path="." />
            <exclude domain="sharedpref" path="." />
            <exclude domain="external" path="." />
            <exclude domain="device_root" path="." />
            <exclude domain="device_file" path="." />
            <exclude domain="device_database" path="." />
            <exclude domain="device_sharedpref" path="." />`;

const DATA_EXTRACTION_RULES = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
    <cloud-backup>${EXCLUDED_DOMAINS}
    </cloud-backup>
    <device-transfer>${EXCLUDED_DOMAINS}
    </device-transfer>
</data-extraction-rules>
`;

const BACKUP_RULES = `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
    <exclude domain="root" path="." />
    <exclude domain="file" path="." />
    <exclude domain="database" path="." />
    <exclude domain="sharedpref" path="." />
    <exclude domain="external" path="." />
</full-backup-content>
`;

function withSecurityResources(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const xmlDir = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
      await fs.promises.mkdir(xmlDir, { recursive: true });
      await fs.promises.writeFile(path.join(xmlDir, 'network_security_config.xml'), NETWORK_SECURITY_CONFIG, 'utf8');
      await fs.promises.writeFile(path.join(xmlDir, 'data_extraction_rules.xml'), DATA_EXTRACTION_RULES, 'utf8');
      await fs.promises.writeFile(path.join(xmlDir, 'backup_rules.xml'), BACKUP_RULES, 'utf8');
      return cfg;
    },
  ]);
}

function withSecurityManifest(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    const application = manifest.manifest.application?.[0];
    if (!application) {
      throw new Error('[with-security-hardening] AndroidManifest.xml has no <application> element');
    }
    application.$ = application.$ || {};
    application.$['android:allowBackup'] = 'false';
    application.$['android:fullBackupContent'] = '@xml/backup_rules';
    application.$['android:dataExtractionRules'] = '@xml/data_extraction_rules';
    application.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    application.$['android:usesCleartextTraffic'] = 'false';

    // Package visibility (Android 11+) for Termux detection and launch intents.
    manifest.manifest.queries = manifest.manifest.queries || [];
    const hasTermux = manifest.manifest.queries.some((query) =>
      (query.package || []).some((pkg) => pkg?.$?.['android:name'] === 'com.termux'),
    );
    if (!hasTermux) {
      const entry = { $: { 'android:name': 'com.termux' } };
      if (manifest.manifest.queries.length > 0) {
        const existing = manifest.manifest.queries[0];
        existing.package = existing.package || [];
        existing.package.push(entry);
      } else {
        manifest.manifest.queries.push({ package: [entry] });
      }
    }
    return cfg;
  });
}

module.exports = function withSecurityHardening(config) {
  config = withSecurityResources(config);
  config = withSecurityManifest(config);
  return config;
};
