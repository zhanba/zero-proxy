# Ziglane privacy policy

Effective December 24, 2026

Ziglane Proxy Switcher helps you choose how Chrome routes web requests. There is no Ziglane account, analytics service or proxy network. The extension does not send your configuration, site visits or route tests to the developer.

## Settings and backups

Profiles, proxy addresses, routing rules, list contents, PAC scripts, source URLs and preferences are saved in this browser profile on your device. Ziglane does not sync them to a cloud account. Your Site tools choice is stored separately and cannot be enabled by importing a backup. The extension also keeps a startup flag and the latest proxy error in browser session storage.

An import reads only the file you choose. Exporting writes a plain-text JSON file. Settings and backups can include private hostnames and access tokens embedded in URLs. Ziglane does not add encryption. Keep these files private and remove exported copies separately.

## Site tools and route testing

Site tools are off by default. If you enable them, opening the toolbar popup on an accessible web page reads the active tab URL to show its expected route and offer a rule for that host. The popup discards credentials and fragments, and removes the path and query from HTTPS URLs before matching. It can use an HTTP path and query in memory. Saving a site rule keeps the hostname. Ziglane keeps no browsing log and does not inspect page content.

The route tester uses the address you enter in memory. It does not contact that address or run custom PAC scripts. If you enable Reload active tab, a toolbar change can reload the current page, making the usual network requests for that page.

## Proxies and remote sources

When a profile is active, Chrome uses your routing settings. A proxy you choose can receive connection details such as your IP address and destination, and can see unencrypted traffic. Its operator sets its own data practices. Choose providers you trust.

Chrome runs selected proxy auto-configuration (PAC) scripts in its routing environment. Scripts can use request hosts, URLs as supplied by Chrome and DNS lookups to make decisions. Chrome retrieves a remote PAC file from its configured server and may fetch it again. A remote script can change. Only use scripts and sources you trust.

Fetching or updating a rule list is manual. Ziglane asks for optional access to the specified HTTPS host. The request omits stored credentials and the referrer and rejects redirects. A list or PAC server receives normal network information, including the connecting IP address and the requested URL, which may include a subscription token.

## Control and deletion

Turn off Site tools in Settings under Privacy. Revoke list access under Rule list permissions. Revocation keeps saved rules, which you can remove in Rules. Delete profiles in Profiles. To stop applying settings, select Restore default and set Startup profile to Keep last selection. Removing the extension clears its local browser storage. Files you exported and any records kept by providers you selected remain under separate control.

## Website and support

The [Ziglane website](https://ziglane.ryannz.com/) serves static files through Cloudflare. The site includes no analytics scripts, advertising or tracking cookies from Ziglane. Cloudflare processes ordinary request information such as IP addresses and requested paths to deliver and protect the site. See [Cloudflare’s privacy policy](https://www.cloudflare.com/privacypolicy/).

For questions or deletion requests about information you have shared publicly, contact the maintainer through [GitHub Issues](https://github.com/zhanba/zero-proxy/issues). Issues are public and subject to [GitHub’s privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). Never post a full backup, credentials, private addresses or subscription links.

## Limited use

Ziglane does not sell data, use it for advertising or provide it to data brokers. Ziglane’s use and transfer of information received from Google APIs complies with the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies), including its Limited Use requirements.

Changes to this policy will appear on this page with an updated effective date.
