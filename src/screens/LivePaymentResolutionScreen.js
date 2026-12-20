import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, SafeAreaView, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { getLivePurchaseHistory, getLivePurchaseReceipt, getLivePurchaseStatus } from '../services/liveEconomyService';
function Surface({ children, colors, style }) { return <View style={[{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 15 }, style]}>{children}</View>; }
export default function LivePaymentResolutionScreen({ navigation }) {
  const { colors, typography } = useTheme();
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const result = await getLivePurchaseHistory(); setPurchases(Array.isArray(result?.purchases) ? result.purchases : []); }
    catch (err) { setError(err?.message || 'Payment records are temporarily unavailable.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); return undefined; }, [load]));
  const refreshStatus = async (id) => {
    setBusy(id); setNotice('');
    try { const result = await getLivePurchaseStatus(id); setNotice('Latest server status: ' + String(result?.purchase?.status || 'unknown').toUpperCase() + '.'); await load(); }
    catch (err) { setError(err?.message || 'The payment status could not be refreshed.'); }
    finally { setBusy(''); }
  };
  const openReceipt = async (id) => {
    setBusy(id);
    try { const result = await getLivePurchaseReceipt(id); if (!result?.downloadUrl) throw new Error('Verified receipt is not available yet.'); await Linking.openURL(result.downloadUrl); }
    catch (err) { setError(err?.message || 'The receipt could not be opened.'); }
    finally { setBusy(''); }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 34, gap: 15 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Go back" style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={20} color={colors.textPrimary} /></TouchableOpacity><View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontSize: 24, fontWeight: '900' }}>Payment support</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>Purchase status, receipts and support.</Text></View></View>
        <Surface colors={colors} style={{ borderColor: colors.primary }}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>How payment resolution works</Text><Text style={{ color: colors.textSecondary, lineHeight: 21, marginTop: 6 }}>Payment status is verified by the purchase provider and ZannyChat server. A pending or failed payment does not create Sparks. Refunds and reversals are handled through the authorised support and provider process; this screen does not promise an automatic refund.</Text></Surface>
        {notice ? <Surface colors={colors}><Text style={{ color: colors.primary, fontWeight: '800' }}>{notice}</Text></Surface> : null}
        {error ? <Surface colors={colors}><Text style={{ color: colors.danger || '#D65A72' }}>{error}</Text><TouchableOpacity onPress={load} accessibilityRole="button" accessibilityLabel="Retry loading payment records" style={{ marginTop: 10 }}><Text style={{ color: colors.primary, fontWeight: '900' }}>Retry</Text></TouchableOpacity></Surface> : null}
        {loading ? <View style={{ padding: 36, alignItems: 'center' }}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.textSecondary, marginTop: 9 }}>Loading purchase records…</Text></View>
          : purchases.length === 0 ? <Surface colors={colors}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>No purchase records</Text><Text style={{ color: colors.textSecondary, marginTop: 5 }}>There are no LIVE Sparks purchases to resolve.</Text></Surface>
          : purchases.map((item) => <Surface key={item.id} colors={colors}><View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}><View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>{Number(item.sparks).toLocaleString()} Sparks</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>{new Date(item.created_at).toLocaleString()}</Text><Text style={{ color: colors.textSecondary, marginTop: 6 }}>Reference: {item.id}</Text></View><Text style={{ color: item.status === 'paid' ? (colors.success || colors.primary) : colors.textSecondary, fontWeight: '900' }}>{String(item.status || 'unknown').toUpperCase()}</Text></View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 13 }}><View style={{ flex: 1 }}><TouchableOpacity onPress={() => refreshStatus(item.id)} disabled={Boolean(busy)} accessibilityRole="button" accessibilityLabel="Refresh payment status" style={{ minHeight: 42, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.primary, fontWeight: '900' }}>{busy === item.id ? 'Checking…' : 'Refresh status'}</Text></TouchableOpacity></View>
              {item.receiptAvailable ? <View style={{ flex: 1 }}><TouchableOpacity onPress={() => openReceipt(item.id)} disabled={Boolean(busy)} accessibilityRole="button" accessibilityLabel="Open verified purchase receipt" style={{ minHeight: 42, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#FFFFFF', fontWeight: '900' }}>{busy === item.id ? 'Opening…' : 'Receipt'}</Text></TouchableOpacity></View> : null}</View>
          </Surface>)}
        <TouchableOpacity onPress={() => navigation.navigate('Help')} accessibilityRole="button" accessibilityLabel="Contact ZannyChat Support" style={{ minHeight: 50, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}><Ionicons name="chatbubble-ellipses-outline" size={18} color="#FFFFFF" /><Text style={{ color: '#FFFFFF', fontWeight: '900' }}>Contact ZannyChat Support</Text></TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}