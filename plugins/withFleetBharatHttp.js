const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

const NETWORK_SECURITY_CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">fleetbharat.com</domain>
    </domain-config>
</network-security-config>
`;

const withFleetBharatHttp = (config) => {
    config = withAndroidManifest(config, (modConfig) => {
        const application = modConfig.modResults.manifest.application?.[0];
        if (!application) {
            throw new Error('AndroidManifest.xml is missing its application element.');
        }

        application.$['android:networkSecurityConfig'] = '@xml/network_security_config';
        application.$['android:usesCleartextTraffic'] = 'true';
        return modConfig;
    });

    return withDangerousMod(config, [
        'android',
        async (modConfig) => {
            const xmlDirectory = path.join(
                modConfig.modRequest.platformProjectRoot,
                'app',
                'src',
                'main',
                'res',
                'xml',
            );
            await fs.promises.mkdir(xmlDirectory, { recursive: true });
            await fs.promises.writeFile(
                path.join(xmlDirectory, 'network_security_config.xml'),
                NETWORK_SECURITY_CONFIG,
            );
            return modConfig;
        },
    ]);
};

module.exports = withFleetBharatHttp;
