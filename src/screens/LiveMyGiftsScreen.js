import React, { useCallback, useState } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { getLiveGiftCollection } from '../services/liveEconomyService';

function Surface({ children, colors }) {
  return <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 15 }}>{children}</View>;
}
export default function LiveMyGiftsScreen({ navigation }) {
  const { colors, typography } = useTheme();
  const [entries, setEntries] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const result = await getLiveGiftCollection();
      setEntries(Array.isArray(result?.entries) ? result.entries : []);
    } catch (err) { setError(err?.message || 'Your gift collection is temporarily unavailable.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); return undefined; }, [load]));
  const visible = entries.filter((entry) => filter === 'all' || entry.direction === filter);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 34, gap: 15 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Go back" style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={20} color={colors.textPrimary} /></TouchableOpacity>
          <View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontSize: 25, fontWeight: '900' }}>My Gifts</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>Your confirmed LIVE gifting history.</Text></View>
          <TouchableOpacity onPress={() => navigation.navigate('LiveGiftStore')} accessibilityRole="button" accessibilityLabel="Open gift store" style={{ width: 44, height: 44, borderRadius: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="gift-outline" size={20} color={colors.primary} /></TouchableOpacity>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {['all', 'sent', 'received'].map((key) => <TouchableOpacity key={key} onPress={() => setFilter(key)} accessibilityRole="button" accessibilityLabel={key === 'all' ? 'Show all gifts' : key === 'sent' ? 'Show sent gifts' : 'Show received gifts'} accessibilityState={{ selected: filter === key }} style={{ flex: 1, minHeight: 42, borderRadius: 13, borderWidth: 1, borderColor: filter === key ? colors.primary : colors.border, backgroundColor: filter === key ? colors.primary : colors.surface, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: filter === key ? '#FFFFFF' : colors.textPrimary, fontWeight: '800', textTransform: 'capitalize' }}>{key}</Text></TouchableOpacity>)}
        </View>
        {loading ? <View style={{ padding: 36, alignItems: 'center' }}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.textSecondary, marginTop: 9 }}>Loading your gifts…</Text></View>
          : error ? <Surface colors={colors}><Text style={{ color: colors.danger || '#D65A72' }}>{error}</Text><TouchableOpacity onPress={load} accessibilityRole="button" accessibilityLabel="Retry loading gift collection" style={{ marginTop: 12 }}><Text style={{ color: colors.primary, fontWeight: '900' }}>Try again</Text></TouchableOpacity></Surface>
          : visible.length === 0 ? <Surface colors={colors}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>No gifts here yet</Text><Text style={{ color: colors.textSecondary, marginTop: 5 }}>Confirmed gifts you send or receive during LIVE sessions will appear here.</Text><TouchableOpacity onPress={() => navigation.navigate('LiveGiftStore')} accessibilityRole="button" accessibilityLabel="Explore the LIVE Gift Store" style={{ marginTop: 14 }}><Text style={{ color: colors.primary, fontWeight: '900' }}>Explore the Gift Store</Text></TouchableOpacity></Surface>
          : visible.map((item) => <Surface key={item.id} colors={colors}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 54, height: 54, borderRadius: 16, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 29 }}>{item.emoji || '🎁'}</Text></View>
            <View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>{item.giftName} × {item.quantity}</Text><Text style={{ color: colors.textSecondary, marginTop: 3 }}>{item.direction === 'sent' ? 'Sent to ' : 'Received from '}{item.counterpartName}</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>{new Date(item.createdAt).toLocaleString()}</Text></View>
            <View style={{ alignItems: 'flex-end' }}><Text style={{ color: colors.primary, fontWeight: '900' }}>⚡ {Number(item.totalSparks || 0).toLocaleString()}</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>{item.direction === 'sent' ? 'Sent' : 'Received'}</Text></View>
          </View></Surface>)}
        <Surface colors={colors}><Text style={{ color: colors.textSecondary, lineHeight: 20 }}>Gift records come from the server's append-only LIVE gift transactions. Sparks are not cash or creator earnings.</Text></Surface>
      </ScrollView>
    </SafeAreaView>
  );
}