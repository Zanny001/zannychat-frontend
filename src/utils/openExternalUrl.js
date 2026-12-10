import { Linking, Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

/**
 * Open a trusted external destination using the in-app browser for web URLs
 * and the operating system for mailto:/tel: destinations.
 *
 * Only explicit http(s), mailto and tel schemes are accepted. This prevents
 * arbitrary custom schemes from being launched by untrusted message content.
 */
export function classifyExternalUrl(value) {
  const destination = String(value || '').trim();
  if (/^https?:\\/\\//i.test(destination)) return 'web';
  if (/^(mailto|tel):/i.test(destination)) return 'system';
  return null;
}

export async function openExternalUrl(value) {
  const destination = String(value || '').trim();
  if (!destination) throw new Error('A destination URL is required.');

  const isWebUrl = /^https?:\/\//i.test(destination);
  const isContactUrl = /^(mailto|tel):/i.test(destination);
  if (!isWebUrl && !isContactUrl) {
    throw new Error('This link uses an unsupported address format.');
  }

  if (isWebUrl && Platform.OS !== 'web') {
    try {
      return await WebBrowser.openBrowserAsync(destination, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
        showTitle: true,
        enableBarCollapsing: true,
      });
    } catch (browserError) {
      // Fall back to the installed browser when the in-app browser cannot open.
      try {
        await Linking.openURL(destination);
        return { type: 'system-browser' };
      } catch {
        throw browserError;
      }
    }
  }

  await Linking.openURL(destination);
  return { type: isWebUrl ? 'system-browser' : 'system-handler' };
}
