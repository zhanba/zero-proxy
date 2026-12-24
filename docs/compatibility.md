# Moving from ZeroOmega to Ziglane

Ziglane 0.3.0 covers the everyday Chrome workflow of choosing a proxy, routing a site by rule and switching back. A setup that relies on automatic authentication, cloud sync, scheduled downloads or nested rules still needs review. Keep the old extension disabled and its backup available until you have checked your routes.

This comparison uses [ZeroOmega 3.5.2 on the Chrome Web Store](https://chromewebstore.google.com/detail/proxy-switchyomega-3-zero/pfnededegaaopdmhkdmcofjmoldfiped), its [release notes](https://github.com/zero-peak/ZeroOmega/releases/tag/v3.5.2), [profile types](https://github.com/zero-peak/ZeroOmega/blob/master/omega-pac/src/profiles.coffee) and [conditions](https://github.com/zero-peak/ZeroOmega/blob/master/omega-pac/src/conditions.coffee). The checks use synthetic backups and local test servers. Individual subscriptions and provider-specific settings can differ. Ziglane is an independent project.

| Workflow                                 | Ziglane 0.3.0        | Migration notes                                                                                                                                                                                                                |
| ---------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Switch from the toolbar                  | Supported            | Pin profiles, use Direct or System, or release control with Restore default.                                                                                                                                                   |
| Fixed servers                            | Supported            | Use HTTP, HTTPS, SOCKS4 or SOCKS5. Set HTTP and HTTPS destinations separately or use one default. Review bypass patterns. FTP-specific settings are skipped.                                                                   |
| Proxy authentication                     | Manual               | Ziglane does not store or fill proxy passwords. Legacy credentials are skipped. Check your provider’s authentication requirements.                                                                                             |
| Proxy auto-configuration                 | Supported            | Select an inline PAC script or a remote PAC URL. Chrome runs the script. Automatic discovery via WPAD has no separate profile.                                                                                                 |
| Ordered Auto Switch rules                | Supported            | The first enabled rule wins. Supported conditions include domain suffixes, host and URL wildcards, literal IPv4 ranges and protocols. Targets are Direct or a fixed proxy.                                                     |
| Advanced conditions and nested switching | Partial              | Common host alternatives, URL wildcards, HTTP keywords, schemes and IPv4 conditions can migrate. Rebuild regular expressions, time conditions and nested profiles outside this rule model before switching.                    |
| Virtual profiles                         | Partial              | A simple alias to Direct or a fixed proxy becomes an Auto Switch profile with that fallback. Existing rules refer to the resolved target. Changing the new fallback does not retarget those rules. Review conversion warnings. |
| Rule lists                               | Partial              | One list per Auto Switch profile, with one positive target. Use domains, common AutoProxy syntax including Base64, or single-target SwitchyOmega Conditions. Exceptions use the fallback. Review skipped lines.                |
| List refresh                             | Manual               | Fetch over HTTPS when needed. An imported URL without rules starts disabled. Fetch, review and save it in Rules. No scheduled refresh.                                                                                         |
| Site shortcuts                           | Partial              | Enable Site tools in the popup to inspect the current route or add a persistent exact-host rule. Temporary overrides, a context menu and a request log are outside this release.                                               |
| Backup and restore                       | Partial              | Import supported JSON and Base64 .bak files. Merge or replace after preview. Export in Ziglane JSON. Legacy UI preferences and sync secrets do not migrate.                                                                    |
| Synchronization                          | Local only           | Export a file for another browser. No automatic browser, Gist or WebDAV sync.                                                                                                                                                  |
| Appearance and startup                   | Supported            | Use light, dark or system theme, choose a startup profile and optionally reload the current tab after toolbar changes.                                                                                                         |
| Browsers                                 | Chromium Manifest V3 | Chrome 125 or newer is the target. Browser tests use Chromium. Edge is unverified. There is no Firefox build.                                                                                                                  |

## Check a migration

1. Export the original configuration. Keep a private copy. A backup may contain secret URLs or credentials.
2. Load Ziglane and open **Backups → Choose backup**. Review every skipped rule and profile. Merge keeps the current active selection. Replace clears active and startup selections.
3. Check your proxy protocols, ports, bypass entries, rule order and fallback. Fetch any missing remote lists from trusted sources. Manual rules run before the list.
4. Use **Route tester** for a matching host, a bypassed host and a site outside the rules. Repeat with any important exceptions. It predicts the route locally. It does not check server availability, perform DNS lookups or execute custom PAC files.
5. Disable the previous proxy manager before activating a profile. Test actual browsing on sites you control. To return to the old setup, use **Restore default**, reset **Startup profile** to **Keep last selection**, disable Ziglane and re-enable the previous extension.

## Matching details

A native domain rule for `example.com` covers the root and subdomains. A native host wildcard `*.example.com` covers subdomains only. A basic Omega host wildcard `*.example.com` is imported as a domain rule to retain its original root match. The Omega pattern `**.example.com` becomes a subdomain-only wildcard.

Chrome hides secure URL paths and queries from PAC matching. Use host rules for HTTPS. Chromium implicitly bypasses loopback and link-local addresses. IPv4 range conditions inspect numeric hosts in the URL. See [Chromium’s proxy reference](https://chromium.googlesource.com/chromium/src/+/HEAD/net/docs/proxy.md) and the [Chrome proxy API](https://developer.chrome.com/docs/extensions/reference/api/proxy).

Each rule list allows up to 1 MB of text and 20,000 parsed entries. A profile can have up to 10,000 manual rules. Local PAC scripts allow up to 1 MB. The validated configuration is limited to 4 MB and the import file to 8 MB.

[Get help](https://ziglane.ryannz.com/support) · [Privacy policy](https://ziglane.ryannz.com/privacy)
