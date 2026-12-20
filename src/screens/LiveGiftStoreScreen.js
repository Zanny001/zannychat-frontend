import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, SafeAreaView, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../theme/ThemeContext';
import {
  createLiveGiftIdempotencyKey,
  getLiveGiftCatalog,
  getLiveGiftWallet,
  sendLiveGift,
} from '../services/liveEconomyService';

const FILTERS = [
  { key: 'all', label: 'All gifts' },
  { key: 'starter', label: 'Under 100' },
  { key: 'premium', label: '100–500' },
  { key: 'signature', label: '500+' },
];

function formatCount(value) {
  const amount = Number(value);
  return Number.isSafeInteger(amount) && amount >= 0 ? amount.toLocaleString() : '—';
}

function giftMatchesFilter(gift, filter) {
  const cost = Number(gift?.spark_cost);
  if (!Number.isSafeInteger(cost) || cost < 0) return false;
  if (filter === 'starter') return cost < 100;
  if (filter === 'premium') return cost >= 100 && cost <= 500;
  if (filter === 'signature') return cost > 500;
  return true;
}

function Surface({ children, colors, style }) {
  return (
    <View style={[{
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 20,
      padding: 15,
    }, style]}>
      {children}
    </View>
  );
}

function Action({ label, onPress, colors, disabled = false, secondary = false }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 48,
        paddingHorizontal: 16,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: secondary ? colors.surface : colors.primary,
        borderWidth: secondary ? 1 : 0,
        borderColor: colors.border,
        opacity: disabled ? 0.48 : 1,
      }}>
      <Text style={{ color: secondary ? colors.textPrimary : '#FFFFFF', fontWeight: '900' }}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function LiveGiftStoreScreen({ navigation, route }) {
  const { colors, spacing, typography } = useTheme();
  const [gifts, setGifts] = useState([]);
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedGift, setSelectedGift] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');

  const streamId = route?.params?.streamId || null;
  const recipientId = route?.params?.recipientId || null;
  const recipientName = route?.params?.recipientName || 'LIVE creator';
  const hasRecipient = Boolean(streamId && recipientId);

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    setError('');
    const [catalogResult, walletResult] = await Promise.allSettled([
      getLiveGiftCatalog(),
      getLiveGiftWallet(),
    ]);
    if (catalogResult.status === 'fulfilled') {
      setGifts(Array.isArray(catalogResult.value?.gifts) ? catalogResult.value.gifts : []);
    } else {
      setError(catalogResult.reason?.message || 'The LIVE gift catalogue is unavailable.');
    }
    if (walletResult.status === 'fulfilled') setWallet(walletResult.value || null);
    else setError((current) => current || walletResult.reason?.message || 'Your Sparks balance could not be verified.');
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(useCallback(() => {
    load();
    return undefined;
  }, [load]));

  const visibleGifts = useMemo(() => gifts
    .filter((gift) => giftMatchesFilter(gift, filter))
    .filter((gift) => !search.trim() || String(gift.display_name || '').toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0)), [gifts, filter, search]);

  const openGift = (gift) => {
    setSelectedGift(gift);
    setQuantity(1);
    setNotice('');
  };

  const confirmGift = async () => {
    if (!selectedGift || !hasRecipient || sending) return;
    const cost = Number(selectedGift.spark_cost) * quantity;
    if (!Number.isSafeInteger(cost) || cost <= 0 || Number(wallet?.balanceSparks) < cost) {
      setNotice('Your verified Sparks balance is not enough for this gift. You can review available purchase options in your wallet.');
      return;
    }
    setSending(true);
    setNotice('');
    try {
      const result = await sendLiveGift({
        streamId,
        recipientId,
        giftId: selectedGift.gift_id,
        quantity,
        idempotencyKey: createLiveGiftIdempotencyKey(),
      });
      setNotice(result?.replayed ? 'This gift request was already confirmed.' : 'Gift sent successfully.');
      setSelectedGift(null);
      await load(true);
    } catch (sendError) {
      setNotice(sendError?.message || 'The gift could not be confirmed. Your wallet has not been assumed to have changed.');
      if (sendError?.code === 'INSUFFICIENT_SPARKS') await load(true);
    } finally {
      setSending(false);
    }
  };

  const balance = Number(wallet?.balanceSparks);
  const balanceLabel = Number.isSafeInteger(balance) && balance >= 0 ? formatCount(balance) : 'Unavailable';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={{ padding: 18, paddingBottom: 36, gap: 16 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={undefined}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Go back"
            style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
            <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textPrimary, fontSize: 25, fontWeight: '900' }}>LIVE Gift Store</Text>
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>Make every moment memorable.</Text>
          </View>
          <TouchableOpacity onPress={() => navigation.navigate('LiveWallet')} accessibilityRole="button" accessibilityLabel="Open Sparks wallet"
            style={{ minHeight: 44, paddingHorizontal: 12, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
            <Text style={{ color: colors.primary, fontWeight: '900' }}>⚡ {balanceLabel}</Text>
          </TouchableOpacity>
        </View>

        <Surface colors={colors} style={{ padding: 18, borderColor: colors.primary }}>
          <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '900', letterSpacing: 1.4 }}>CROWN AURORA COLLECTION</Text>
          <Text style={{ color: colors.textPrimary, fontSize: 21, fontWeight: '900', marginTop: 8 }}>Send a little wonder.</Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 21, marginTop: 6 }}>
            Explore the server-published gift catalogue. Gift costs are charged in Sparks, not cash.
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
            <View style={{ flex: 1 }}><Action label="Buy Sparks" onPress={() => navigation.navigate('LiveWallet')} colors={colors} /></View>
            <View style={{ flex: 1 }}><Action label="Transactions" onPress={() => navigation.navigate('LiveTransactions')} colors={colors} secondary /></View>
            <View style={{ flex: 1 }}><Action label="My Gifts" onPress={() => navigation.navigate('LiveMyGifts')} colors={colors} secondary /></View>
          </View>
        </Surface>

        {hasRecipient ? (
          <Surface colors={colors} style={{ padding: 12 }}>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Gifting to</Text>
            <Text style={{ color: colors.textPrimary, fontWeight: '900', marginTop: 3 }}>{recipientName}</Text>
          </Surface>
        ) : null}

        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search gifts"
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel="Search LIVE gifts"
          style={{ minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.textPrimary, paddingHorizontal: 15 }}
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {FILTERS.map((item) => {
            const active = filter === item.key;
            return (
              <TouchableOpacity key={item.key} onPress={() => setFilter(item.key)} accessibilityRole="button" accessibilityLabel={item.label} accessibilityState={{ selected: active }}
                style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 13, justifyContent: 'center', backgroundColor: active ? colors.primary : colors.surface, borderWidth: 1, borderColor: active ? colors.primary : colors.border }}>
                <Text style={{ color: active ? '#FFFFFF' : colors.textPrimary, fontWeight: '800', fontSize: 12 }}>{item.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {error ? <Surface colors={colors} style={{ borderColor: colors.danger || '#D65A72' }}>
          <Text style={{ color: colors.danger || '#D65A72', fontWeight: '800' }}>{error}</Text>
          <View style={{ marginTop: 10 }}><Action label="Try again" onPress={() => load()} colors={colors} secondary /></View>
        </Surface> : null}

        {loading ? <View style={{ padding: 36, alignItems: 'center' }}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.textSecondary, marginTop: 10 }}>Loading verified gift catalogue…</Text></View>
          : visibleGifts.length === 0 ? <Surface colors={colors}><Text style={{ color: colors.textPrimary, fontWeight: '800' }}>No matching gifts</Text><Text style={{ color: colors.textSecondary, marginTop: 5 }}>Try another search or price range.</Text></Surface>
          : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {visibleGifts.map((gift) => (
              <TouchableOpacity key={gift.gift_id} onPress={() => openGift(gift)} accessibilityRole="button" accessibilityLabel={'View ' + gift.display_name + ', ' + formatCount(gift.spark_cost) + ' Sparks'}
                style={{ width: '48%', minHeight: 156, padding: 14, borderRadius: 19, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 38 }}>{gift.emoji || '🎁'}</Text>
                <Text numberOfLines={1} style={{ color: colors.textPrimary, fontWeight: '900', marginTop: 8 }}>{gift.display_name}</Text>
                <Text style={{ color: colors.primary, fontWeight: '900', marginTop: 5 }}>⚡ {formatCount(gift.spark_cost)}</Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>{formatCount(gift.score_points)} creator points</Text>
              </TouchableOpacity>
            ))}
          </View>}

        <Surface colors={colors}>
          <Text style={{ color: colors.textPrimary, fontWeight: '900' }}>Gift safely</Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 20, marginTop: 5 }}>
            The server confirms the recipient, LIVE membership, wallet debit and gift delivery together. A displayed balance never substitutes for server confirmation.
          </Text>
        </Surface>
      </ScrollView>

      <Modal visible={Boolean(selectedGift)} transparent animationType="fade" onRequestClose={() => setSelectedGift(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(3,4,12,0.78)', justifyContent: 'center', padding: 20 }}>
          <Surface colors={colors} style={{ padding: 22, borderColor: colors.primary }}>
            <TouchableOpacity onPress={() => setSelectedGift(null)} accessibilityRole="button" accessibilityLabel="Close gift details" style={{ alignSelf: 'flex-end', padding: 6 }}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
            <Text style={{ textAlign: 'center', fontSize: 58 }}>{selectedGift?.emoji || '🎁'}</Text>
            <Text style={{ color: colors.textPrimary, textAlign: 'center', fontSize: 22, fontWeight: '900', marginTop: 8 }}>{selectedGift?.display_name}</Text>
            <Text style={{ color: colors.primary, textAlign: 'center', fontWeight: '900', marginTop: 6 }}>⚡ {formatCount(selectedGift?.spark_cost)} Sparks each</Text>
            <Text style={{ color: colors.textSecondary, textAlign: 'center', marginTop: 5 }}>{formatCount(selectedGift?.score_points)} creator points per gift</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 22, marginVertical: 20 }}>
              <TouchableOpacity onPress={() => setQuantity((value) => Math.max(1, value - 1))} accessibilityRole="button" accessibilityLabel="Decrease gift quantity"
                style={{ width: 42, height: 42, borderRadius: 14, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="remove" size={20} color={colors.textPrimary} /></TouchableOpacity>
              <Text style={{ color: colors.textPrimary, fontSize: 22, fontWeight: '900' }}>{quantity}</Text>
              <TouchableOpacity onPress={() => setQuantity((value) => Math.min(20, value + 1))} accessibilityRole="button" accessibilityLabel="Increase gift quantity"
                style={{ width: 42, height: 42, borderRadius: 14, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add" size={20} color={colors.textPrimary} /></TouchableOpacity>
            </View>
            <Text style={{ color: colors.textSecondary, textAlign: 'center', marginBottom: 14 }}>Total: ⚡ {formatCount(Number(selectedGift?.spark_cost) * quantity)} Sparks</Text>
            {notice ? <Text accessibilityRole="alert" style={{ color: colors.textSecondary, textAlign: 'center', marginBottom: 12 }}>{notice}</Text> : null}
            {hasRecipient ? (
              <Action label={sending ? 'Confirming gift…' : 'Confirm & send gift'} onPress={confirmGift} colors={colors} disabled={sending || !Number.isSafeInteger(balance) || balance < Number(selectedGift?.spark_cost) * quantity} />
            ) : (
              <Action label="Open a LIVE to send" onPress={() => { setSelectedGift(null); navigation.navigate('Main', { screen: 'LIVE' }); }} colors={colors} />
            )}
            <View style={{ marginTop: 9 }}><Action label="Get more Sparks" onPress={() => { setSelectedGift(null); navigation.navigate('LiveWallet'); }} colors={colors} secondary /></View>
          </Surface>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
