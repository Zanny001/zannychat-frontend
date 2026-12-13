/**
 * Resolve Updates through the root Main tab route so entry points inside
 * nested tab screens and future stack callers share one canonical target.
 */
export function navigateToUpdates(navigation, params) {
  if (!navigation) return false;
  const parent = navigation.getParent?.();
  if (parent?.navigate) {
    parent.navigate('Main', { screen: 'Updates', params });
    return true;
  }
  if (typeof navigation.navigate === 'function') {
    navigation.navigate('Updates', params);
    return true;
  }
  return false;
}
