import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { reportClientRenderError } from '../services/clientDiagnostics';

// Keep a Status/Updates render failure inside its own route. A broken story
// view must never take down the Chats home or the main navigation shell.
export default class StatusRouteErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, diagnosticId: null, errorSummary: null };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    const errorName = String(error?.name || 'Error').slice(0, 60);
    const rawMessage = String(error?.message || 'Unknown Status rendering error');
    // Keep enough information to identify common render failures without
    // exposing URLs, credentials, or an entire stack trace in the UI.
    const safeMessage = rawMessage
      .replace(/https?:\/\/\S+/gi, '[url]')
      .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
      .replace(/(access[_-]?token|refresh[_-]?token|authorization)\s*[:=]\s*\S+/gi, '$1=[redacted]')
      .slice(0, 220);
    this.setState({ errorSummary: `${errorName}: ${safeMessage}` });
    console.error('[status] Unhandled Updates render error:', {
      route: this.props.routeName || 'Updates',
      name: errorName,
      message: safeMessage,
      componentStack: info?.componentStack || '',
    });
    reportClientRenderError({
      sector: 'status',
      route: this.props.routeName || 'Updates',
      error,
      componentStack: info?.componentStack || '',
    }).then((diagnosticId) => {
      if (diagnosticId) this.setState({ diagnosticId });
    });
  }

  handleReturn = () => {
    const navigation = this.props.navigation;
    const rootNavigation = navigation?.getParent?.() || navigation;
    if (rootNavigation?.navigate) rootNavigation.navigate('Main', { screen: 'Chats' });
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <View style={styles.container} accessibilityRole="alert">
        <View style={styles.panel}>
          <Text style={styles.eyebrow}>ZANNYCHAT · UPDATES</Text>
          <Text style={styles.title}>Updates couldn’t open</Text>
          <Text style={styles.description}>
            Your chats are safe. Return to Chats and try Updates again. If the issue continues, the diagnostic reference helps us trace the failure.
          </Text>
          {this.state.errorSummary ? (
            <Text selectable style={styles.code}>Technical detail: {this.state.errorSummary}</Text>
          ) : null}
          {this.state.diagnosticId ? (
            <Text selectable style={styles.code}>Diagnostic reference: {this.state.diagnosticId}</Text>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Return to Chats" onPress={this.handleReturn} style={styles.button}>
            <Text style={styles.buttonText}>Return to Chats</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Retry opening Updates" onPress={() => this.setState({ hasError: false, diagnosticId: null, errorSummary: null })} style={styles.retry}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: '100%', alignItems: 'center', justifyContent: 'center', padding: 22, backgroundColor: '#090B16' },
  panel: { width: '100%', maxWidth: 420, padding: 26, borderRadius: 22, backgroundColor: '#15182A', borderWidth: 1, borderColor: 'rgba(157,128,255,0.28)' },
  eyebrow: { color: '#B7A3FF', fontSize: 11, fontWeight: '800', letterSpacing: 1.8, marginBottom: 12 },
  title: { color: '#FFFFFF', fontSize: 22, lineHeight: 29, fontWeight: '800' },
  description: { color: '#C2C5D4', fontSize: 14, lineHeight: 21, marginTop: 10 },
  code: { color: '#B7A3FF', fontSize: 11, marginTop: 12 },
  button: { minHeight: 48, marginTop: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#8B6CFF' },
  buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  retry: { minHeight: 44, marginTop: 8, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: '#C2C5D4', fontSize: 13, fontWeight: '700' },
});
