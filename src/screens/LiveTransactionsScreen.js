import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, SafeAreaView, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { getLiveGiftCollection, getLivePurchaseHistory, getLivePurchaseReceipt } from '../services/liveEconomyService';

function Surface({ children, colors }) {
  return <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 15 }}>{children}</View>;
}
function formatMoney(value, currency) {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 0) return 'Amount unavailable';
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency: currency || 'NGN' }).format(amount / 100);
}
export default function LiveTransactionsScreen({ navigation }) {
  const { colors, typography } = useTheme();
  const [purchases, setPurchases] = useState([]);
  const [gifts, setGifts] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyReceipt, setBusyReceipt] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    const [p, g] = await Promise.allSettled([getLivePurchaseHistory(), getLiveGiftCollection()]);
    if (p.status === 'fulfilled') setPurchases(Array.isArray(p.value?.purchases) ? p.value.purchases : []);
    if (g.status === 'fulfilled') setGifts(Array.isArray(g.value?.entries) ? g.value.entries : []);
    const failed = [p, g].find((item) => item.status === 'rejected');
    if (failed) setError(failed.reason?.message || 'Some transaction records could not be loaded.');
    setLoading(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); return undefined; }, [load]));
  const rows = [
    ...(filter === 'all' || filter === 'purchases' ? purchases.map((item) => ({ ...item, kind: 'purchase', date: item.created_at })) : []),
    ...(filter === 'all' || filter === 'gifts' ? gifts.map((item) => ({ ...item, kind: 'gift', date: item.createdAt })) : []),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const openReceipt = async (id) => {
    setBusyReceipt(id);
    try {
      const receipt = await getLivePurchaseReceipt(id);
      if (!receipt?.downloadUrl) throw new Error('A verified receipt link is not available yet.');
      await Linking.openURL(receipt.downloadUrl);
    } catch (err) { setError(err?.message || 'Receipt could not be opened.'); }
    finally { setBusyReceipt(''); }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 34, gap: 15 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Go back" style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={20} color={colors.textPrimary} /></TouchableOpacity>
          <View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontSize: 25, fontWeight: '900' }}>Transactions</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>Purchases, gift movements and receipts.</Text></View>
          <TouchableOpacity onPress={() => navigation.navigate('LiveWallet')} accessibilityRole="button" accessibilityLabel="Open wallet" style={{ width: 44, height: 44, borderRadius: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="wallet-outline" size={20} color={colors.primary} /></TouchableOpacity>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>{[['all','All'],['purchases','Purchases'],['gifts','Gifts']].map(([key,label]) => <TouchableOpacity key={key} onPress={() => setFilter(key)} accessibilityRole="button" accessibilityLabel={'Show ' + label.toLowerCase() + ' transactions'} accessibilityState={{ selected: filter === key }} style={{ flex: 1, minHeight: 42, borderRadius: 13, borderWidth: 1, borderColor: filter === key ? colors.primary : colors.border, backgroundColor: filter === key ? colors.primary : colors.surface, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: filter === key ? '#FFFFFF' : colors.textPrimary, fontWeight: '800' }}>{label}</Text></TouchableOpacity>)}</View>
        {error ? <Surface colors={colors}><Text style={{ color: colors.danger || '#D65A72' }}>{error}</Text><TouchableOpacity onPress={load} accessibilityRole="button" accessibilityLabel="Retry loading transactions" style={{ marginTop: 10 }}><Text style={{ color: colors.primary, fontWeight: '900' }}>Retry</Text></TouchableOpacity></Surface> : null}
        {loading ? <View style={{ padding: 36, alignItems: 'center' }}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.textSecondary, marginTop: 9 }}>Loading transaction history…</Text></View>
          : rows.length === 0 ? <Surface colors={colors}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>No transactions yet</Text><Text style={{ color: colors.textSecondary, marginTop: 5 }}>Confirmed purchases and gifts will appear here.</Text></Surface>
          : rows.map((item) => <Surface key={item.id} colors={colors}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={item.kind === 'purchase' ? 'flash-outline' : 'gift-outline'} size={20} color={colors.primary} /></View>
            <View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>{item.kind === 'purchase' ? Number(item.sparks).toLocaleString() + ' Sparks purchase' : (item.direction === 'sent' ? 'Gift sent · ' : 'Gift received · ') + item.giftName}</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>{new Date(item.date).toLocaleString()}</Text></View>
            <View style={{ alignItems: 'flex-end' }}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>{item.kind === 'purchase' ? formatMoney(item.amount_minor, item.currency) : '⚡ ' + Number(item.totalSparks || 0).toLocaleString()}</Text><Text style={[typography.caption, { color: item.status === 'paid' ? (colors.success || colors.primary) : colors.textSecondary, marginTop: 3 }]}>{item.kind === 'purchase' ? String(item.status || 'pending').toUpperCase() : item.direction.toUpperCase()}</Text></View>
          </View>
          {item.kind === 'purchase' && item.receiptAvailable ? <TouchableOpacity onPress={() => openReceipt(item.id)} disabled={Boolean(busyReceipt)} accessibilityRole="button" accessibilityLabel="Open verified purchase receipt" style={{ minHeight: 42, marginTop: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}><Ionicons name="document-text-outline" size={17} color={colors.primary} /><Text style={{ color: colors.primary, fontWeight: '900' }}>{busyReceipt === item.id ? 'Opening receipt…' : 'View verified receipt'}</Text></TouchableOpacity> : null}
          </Surface>)}
        <Surface colors={colors}><Text style={{ color: colors.textSecondary, lineHeight: 20 }}>Purchases and gift transactions are separate server records. Sparks are not cash or creator earnings.</Text><TouchableOpacity onPress={() => navigation.navigate('LivePaymentResolution')} accessibilityRole="button" accessibilityLabel="Get help with a payment" style={{ marginTop: 12 }}><Text style={{ color: colors.primary, fontWeight: '900' }}>Need help with a payment?</Text></TouchableOpacity><TouchableOpacity onPress={() => navigation.navigate('LiveMyGifts')} accessibilityRole="button" accessibilityLabel="Open My Gifts" style={{ marginTop: 9 }}><Text style={{ color: colors.primary, fontWeight: '900' }}>Open My Gifts</Text></TouchableOpacity></Surface>
      </ScrollView>
    </SafeAreaView>
  );
}