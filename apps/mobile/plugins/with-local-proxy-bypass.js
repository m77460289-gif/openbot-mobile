// Config plugin: installs a global ProxySelector at app startup that sends loopback
// and LAN traffic directly, bypassing any VPN-provided HTTP proxy.
//
// Some VPN apps (e.g. v2rayNG / pattng) advertise a local HTTP proxy (127.0.0.1:10808).
// Android's default ProxySelector picks it up for every destination, including
// 127.0.0.1; the proxy strips WebSocket upgrade headers and the connection to the
// local Openbot host fails with HTTP 426.
//
// React Native's Android runtime is consumed as a prebuilt Maven artifact
// (com.facebook.react:react-android), so patching node_modules/react-native has no
// effect on the APK. Injecting the selector in MainApplication.onCreate() runs before
// any OkHttp client (fetch, WebSocket, expo modules) is created and works with the
// prebuilt artifact.
const { withDangerousMod, withMainApplication } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const INSTALL_CALL = 'LocalProxyBypass.install()';

function kotlinSource(packageName) {
  return `package ${packageName}

import java.io.IOException
import java.net.Proxy
import java.net.ProxySelector
import java.net.SocketAddress
import java.net.URI

/**
 * Routes loopback and LAN traffic directly, bypassing any VPN-provided HTTP proxy.
 * VPN apps such as v2rayNG advertise a local HTTP proxy that strips WebSocket upgrade
 * headers, which breaks the connection to the local Openbot host. Non-local traffic
 * keeps using the platform default proxy selector.
 */
object LocalProxyBypass {
  @Volatile private var installed = false

  @JvmStatic
  fun install() {
    if (installed) return
    installed = true
    ProxySelector.setDefault(BypassSelector(ProxySelector.getDefault()))
  }
}

private class BypassSelector(private val delegate: ProxySelector?) : ProxySelector() {
  override fun select(uri: URI): List<Proxy> {
    val host = uri.host?.lowercase()
    if (host != null && isLocalHost(host)) {
      return listOf(Proxy.NO_PROXY)
    }
    return try {
      delegate?.select(uri) ?: listOf(Proxy.NO_PROXY)
    } catch (e: IllegalArgumentException) {
      listOf(Proxy.NO_PROXY)
    }
  }

  override fun connectFailed(uri: URI, sa: SocketAddress, ioe: IOException) {
    delegate?.connectFailed(uri, sa, ioe)
  }

  private fun isLocalHost(host: String): Boolean {
    if (host == "localhost" || host == "::1" || host == "[::1]" || host == "0.0.0.0") {
      return true
    }
    if (
        host.startsWith("127.") ||
            host.startsWith("10.") ||
            host.startsWith("192.168.") ||
            host.startsWith("169.254.")
    ) {
      return true
    }
    if (host.startsWith("172.")) {
      val second = host.split('.').getOrNull(1)?.toIntOrNull()
      if (second != null && second in 16..31) {
        return true
      }
    }
    return host.endsWith(".local")
  }
}
`;
}

function withProxyBypassSourceFile(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const packageName = cfg.android?.package;
      if (!packageName) {
        throw new Error('[with-local-proxy-bypass] android.package is required');
      }
      const dir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        ...packageName.split('.')
      );
      await fs.promises.mkdir(dir, { recursive: true });
      await fs.promises.writeFile(path.join(dir, 'LocalProxyBypass.kt'), kotlinSource(packageName), 'utf8');
      return cfg;
    },
  ]);
}

function withProxyBypassInstall(config) {
  return withMainApplication(config, (cfg) => {
    const { contents, language } = cfg.modResults;
    if (contents.includes(INSTALL_CALL)) {
      return cfg;
    }
    if (language !== 'kt') {
      throw new Error(`[with-local-proxy-bypass] unsupported MainApplication language: ${language}`);
    }
    const anchor = /(override fun onCreate\(\)\s*\{\s*\n\s*super\.onCreate\(\)\s*\n)/;
    if (!anchor.test(contents)) {
      throw new Error(
        '[with-local-proxy-bypass] could not find onCreate()/super.onCreate() in MainApplication.kt'
      );
    }
    cfg.modResults.contents = contents.replace(anchor, `$1    ${INSTALL_CALL}\n`);
    return cfg;
  });
}

module.exports = function withLocalProxyBypass(config) {
  config = withProxyBypassSourceFile(config);
  config = withProxyBypassInstall(config);
  return config;
};
