import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  CharacterStyle,
  CharacterViewAngle,
  CoinTransaction,
  GameState,
  LeaderboardEntry,
  MarketListing,
} from '../types/game';
import { CHARACTERS, SHOP_ITEM_MAP } from '../data/gameData';
import {
  filterSafeDisplayName,
  getMarketPriceBounds,
  isTradableCosmeticItem,
  sanitizePublicAvatarUrl,
} from '../data/education';
import {
  normalizeCharacterStyle,
  normalizeViewAngle,
  resolveCharacterPortraitUrl,
} from './characterStyles';
import { db, handleFirestoreError, OperationType } from './firebase';
import { getCurrentWeekKey } from './storage';

const SAVES_COL = 'playerSaves';
const LEADERBOARD_COL = 'leaderboard';
const MARKET_COL = 'marketListings';

/**
 * Sample leaderboard preview entries (ALWAYS clearly marked isSample: true
 * and hidden unless user explicitly clicks "Xem thử dữ liệu mẫu").
 */
export const SAMPLE_LEADERBOARD: LeaderboardEntry[] = [
  {
    userId: 'sample_1',
    displayName: 'Ngọc Lan (MẪU)',
    avatarUrl: '/src/assets/images/anime_magic_portrait_1798389485462.webp',
    charId: 'linh',
    charStyle: 'anime2d',
    viewAngle: 'front',
    level: 12,
    totalTingles: 18450,
    wins: 14,
    matchesPlayed: 19,
    sessionsCompleted: 42,
    weeklyScore: 4250,
    weeklyKey: getCurrentWeekKey(),
    isSample: true,
  },
  {
    userId: 'sample_2',
    displayName: 'Minh Thư (MẪU)',
    avatarUrl: '/src/assets/images/pixar_mai_portrait_1798388492186.webp',
    charId: 'mai',
    charStyle: 'pixar3d',
    viewAngle: 'left',
    level: 9,
    totalTingles: 12300,
    wins: 8,
    matchesPlayed: 14,
    sessionsCompleted: 31,
    weeklyScore: 3100,
    weeklyKey: getCurrentWeekKey(),
    isSample: true,
  },
  {
    userId: 'sample_3',
    displayName: 'Bảo Vy (MẪU)',
    avatarUrl: '/src/assets/images/anime_elf_portrait_1798389485199.webp',
    charId: 'vy',
    charStyle: 'anime2d',
    viewAngle: 'right',
    level: 7,
    totalTingles: 8920,
    wins: 5,
    matchesPlayed: 11,
    sessionsCompleted: 24,
    weeklyScore: 2150,
    weeklyKey: getCurrentWeekKey(),
    isSample: true,
  },
];

// ================= COIN TRANSACTION LEDGER =================
export async function recordCloudTransaction(
  uid: string,
  tx: Omit<CoinTransaction, 'id' | 'createdAt'>
): Promise<void> {
  const path = `${SAVES_COL}/${uid}/transactions`;
  try {
    await addDoc(collection(db, SAVES_COL, uid, 'transactions'), {
      ownerId: uid,
      type: tx.type,
      amount: Math.round(tx.amount),
      balanceAfter: Math.max(0, Math.round(tx.balanceAfter)),
      reason: tx.reason.slice(0, 100),
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Could not record transaction:', error);
  }
}

export async function fetchCloudTransactions(uid: string): Promise<CoinTransaction[]> {
  const path = `${SAVES_COL}/${uid}/transactions`;
  try {
    const q = query(
      collection(db, SAVES_COL, uid, 'transactions'),
      orderBy('createdAtMs', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        type: data.type || 'earn',
        amount: typeof data.amount === 'number' ? data.amount : 0,
        balanceAfter: typeof data.balanceAfter === 'number' ? data.balanceAfter : 0,
        reason: typeof data.reason === 'string' ? data.reason : '',
        createdAt: typeof data.createdAtMs === 'number' ? data.createdAtMs : Date.now(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ================= PUBLIC REAL LEADERBOARD =================
export interface LeaderboardFetchMeta {
  entries: LeaderboardEntry[];
  excludedGuestCount: number;
  mergedDuplicateCount: number;
  legacyCount: number;
}

function normalizeNameKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function isGenericGuestName(normName: string): boolean {
  return (
    !normName ||
    normName === 'nguoi choi' ||
    normName === 'khach' ||
    normName === 'khach spa' ||
    normName === 'ban nho spa' ||
    normName.startsWith('khach ')
  );
}

function isTestLikeName(rawName: string): boolean {
  const upper = rawName.toUpperCase();
  if (
    upper.includes('(MẪU)') ||
    upper.includes('(MAU)') ||
    upper.includes('[TEST]') ||
    upper.includes('(TEST)') ||
    upper.includes('DEMO')
  ) {
    return true;
  }
  const norm = normalizeNameKey(rawName);
  // Matches standalone "test", "test28", "WiCanTest28", "user_test", "fake", "sample", "temp"
  if (/(^|[^a-z])(test|fake|sample|temp|bot)([^a-z]|$)/i.test(norm)) return true;
  if (/[a-z0-9]test\d*$/i.test(norm.replace(/\s+/g, ''))) return true;
  return false;
}

function isGuestOrTestRow(
  docId: string,
  data: Record<string, unknown>,
  excludeAnonymousUid?: string | null
): boolean {
  if (excludeAnonymousUid && docId === excludeAnonymousUid) return true;
  if (data.isAnonymous === true) return true;
  if (data.accountType === 'guest') return true;
  const lowId = docId.toLowerCase();
  if (lowId.startsWith('guest_') || lowId.startsWith('anon_') || lowId.startsWith('sample_')) {
    return true;
  }
  const rawName = typeof data.displayName === 'string' ? data.displayName : '';
  if (isTestLikeName(rawName)) {
    return true;
  }
  const normName = normalizeNameKey(rawName);
  if (data.accountType !== 'official' && isGenericGuestName(normName)) {
    return true;
  }
  // Hide ALL zero-activity rows (0 points, 0 wins, 0 matches, 0 weekly) even if marked official,
  // so empty/legacy Google profiles never clutter the public honor board.
  const t = typeof data.totalTingles === 'number' && Number.isFinite(data.totalTingles) ? data.totalTingles : 0;
  const w = typeof data.wins === 'number' && Number.isFinite(data.wins) ? data.wins : 0;
  const mp = typeof data.matchesPlayed === 'number' && Number.isFinite(data.matchesPlayed) ? data.matchesPlayed : 0;
  const ws = typeof data.weeklyScore === 'number' && Number.isFinite(data.weeklyScore) ? data.weeklyScore : 0;
  if (t <= 0 && w <= 0 && mp <= 0 && ws <= 0) {
    return true;
  }
  return false;
}

export function shouldHideLeaderboardRow(
  docId: string,
  data: Record<string, unknown>,
  excludeAnonymousUid?: string | null
): boolean {
  return isGuestOrTestRow(docId, data, excludeAnonymousUid);
}

function pickPreferredEntry(a: LeaderboardEntry, b: LeaderboardEntry): LeaderboardEntry {
  const rankType = (e: LeaderboardEntry) => (e.accountType === 'official' ? 2 : 1);
  if (rankType(a) !== rankType(b)) return rankType(a) > rankType(b) ? a : b;
  const aUpdated = a.updatedAtMs ?? 0;
  const bUpdated = b.updatedAtMs ?? 0;
  if (aUpdated !== bUpdated) return aUpdated > bUpdated ? a : b;
  if (a.totalTingles !== b.totalTingles) return a.totalTingles > b.totalTingles ? a : b;
  if (Boolean(a.charId) !== Boolean(b.charId)) return a.charId ? a : b;
  if (Boolean(a.avatarUrl) !== Boolean(b.avatarUrl)) return a.avatarUrl ? a : b;
  if (a.wins !== b.wins) return a.wins > b.wins ? a : b;
  if (a.level !== b.level) return a.level > b.level ? a : b;
  return a;
}

function mergeTwoEntries(primary: LeaderboardEntry, secondary: LeaderboardEntry): LeaderboardEntry {
  const safeAvatar = sanitizePublicAvatarUrl(primary.avatarUrl) || sanitizePublicAvatarUrl(secondary.avatarUrl);
  const charId = primary.charId || secondary.charId;
  const charStyle = primary.charId ? primary.charStyle : secondary.charStyle || primary.charStyle;
  const viewAngle = primary.charId ? primary.viewAngle : secondary.viewAngle || primary.viewAngle;
  // When the winning row is an active official account with real score, keep its canonical stats
  // so legacy/guest duplicates never inflate an official account's score or wins.
  if (primary.accountType === 'official' && primary.totalTingles > 0) {
    return {
      ...primary,
      avatarUrl: safeAvatar,
      charId,
      charStyle,
      viewAngle,
      updatedAtMs: Math.max(primary.updatedAtMs ?? 0, secondary.updatedAtMs ?? 0),
    };
  }
  return {
    ...primary,
    avatarUrl: safeAvatar,
    charId,
    charStyle,
    viewAngle,
    level: Math.max(primary.level, secondary.level),
    totalTingles: Math.max(primary.totalTingles, secondary.totalTingles),
    wins: Math.max(primary.wins, secondary.wins),
    matchesPlayed: Math.max(primary.matchesPlayed, secondary.matchesPlayed),
    sessionsCompleted: Math.max(primary.sessionsCompleted ?? 0, secondary.sessionsCompleted ?? 0),
    weeklyScore:
      primary.weeklyKey === secondary.weeklyKey
        ? Math.max(primary.weeklyScore, secondary.weeklyScore)
        : primary.weeklyScore,
    updatedAtMs: Math.max(primary.updatedAtMs ?? 0, secondary.updatedAtMs ?? 0),
  };
}

export async function deleteGuestLeaderboardEntry(uid: string): Promise<void> {
  if (!uid) return;
  try {
    await deleteDoc(doc(db, LEADERBOARD_COL, uid));
  } catch {
    // Best-effort cleanup; ignore if doc does not exist or permissions disallow
  }
}

export async function syncLeaderboardEntry(
  uid: string,
  state: GameState,
  displayName: string,
  avatarUrl: string
): Promise<void> {
  const currentWeek = getCurrentWeekKey();
  const safeName = filterSafeDisplayName(
    displayName || state.displayName || 'Bạn Nhỏ Spa',
    'Bạn Nhỏ Spa'
  ).name;
  const safeWeeklyScore =
    state.weeklyKey === currentWeek ? Math.max(0, Math.round(state.weeklyScore)) : 0;
  const chosenChar = CHARACTERS.find((c) => c.id === state.selectedChar) || CHARACTERS[0];
  const chosenStyle = normalizeCharacterStyle(state.characterStyle);
  const chosenAngle = normalizeViewAngle(state.viewAngle);
  const safeAvatarUrl =
    sanitizePublicAvatarUrl(avatarUrl) ||
    sanitizePublicAvatarUrl(resolveCharacterPortraitUrl(chosenChar, chosenStyle));
  try {
    await setDoc(
      doc(db, LEADERBOARD_COL, uid),
      {
        userId: uid,
        displayName: safeName.trim().slice(0, 32),
        avatarUrl: safeAvatarUrl,
        charId: chosenChar.id,
        charStyle: chosenStyle,
        viewAngle: chosenAngle,
        level: Math.max(1, Math.min(999, Math.round(state.level))),
        totalTingles: Math.max(0, Math.round(state.totalTingles)),
        wins: Math.max(0, Math.round(state.wins)),
        matchesPlayed: Math.max(0, Math.round(state.matchesPlayed)),
        sessionsCompleted: Math.max(0, Math.round(state.sessionsCompleted)),
        weeklyScore: safeWeeklyScore,
        weeklyKey: currentWeek,
        accountType: 'official',
        isAnonymous: false,
        updatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Could not sync leaderboard:', error);
  }
}

export async function fetchLeaderboardWithMeta(
  mode: 'global' | 'weekly',
  sortField: 'totalTingles' | 'wins' | 'level',
  options?: { excludeAnonymousUid?: string | null }
): Promise<LeaderboardFetchMeta> {
  const path = LEADERBOARD_COL;
  try {
    const field = mode === 'weekly' ? 'weeklyScore' : sortField;
    const q = query(collection(db, LEADERBOARD_COL), orderBy(field, 'desc'), limit(150));
    const snap = await getDocs(q);
    const currentWeek = getCurrentWeekKey();

    let excludedGuestCount = 0;
    let mergedDuplicateCount = 0;

    // 1. Filter out guest/anonymous/test/0-score legacy rows & deduplicate by unique userId
    const byUid = new Map<string, LeaderboardEntry>();
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      if (isGuestOrTestRow(d.id, data, options?.excludeAnonymousUid)) {
        excludedGuestCount += 1;
        continue;
      }
      const accountType: LeaderboardEntry['accountType'] =
        data.accountType === 'official' ? 'official' : 'legacy';
      const rawCharId = typeof data.charId === 'string' && data.charId.trim() ? data.charId.trim() : undefined;
      const entry: LeaderboardEntry = {
        userId: d.id,
        displayName: filterSafeDisplayName(
          typeof data.displayName === 'string' ? data.displayName : '',
          'Bạn Nhỏ Spa'
        ).name,
        // NEVER let legacy Google photoURLs pass through to public leaderboard!
        avatarUrl: sanitizePublicAvatarUrl(typeof data.avatarUrl === 'string' ? data.avatarUrl : ''),
        charId: rawCharId,
        charStyle: data.charStyle ? normalizeCharacterStyle(data.charStyle) : undefined,
        viewAngle: data.viewAngle ? normalizeViewAngle(data.viewAngle) : undefined,
        level: typeof data.level === 'number' && Number.isFinite(data.level) ? Math.max(1, data.level) : 1,
        totalTingles: typeof data.totalTingles === 'number' && Number.isFinite(data.totalTingles) ? Math.max(0, data.totalTingles) : 0,
        wins: typeof data.wins === 'number' && Number.isFinite(data.wins) ? Math.max(0, data.wins) : 0,
        matchesPlayed: typeof data.matchesPlayed === 'number' && Number.isFinite(data.matchesPlayed) ? Math.max(0, data.matchesPlayed) : 0,
        sessionsCompleted: typeof data.sessionsCompleted === 'number' && Number.isFinite(data.sessionsCompleted) ? Math.max(0, data.sessionsCompleted) : 0,
        weeklyScore:
          data.weeklyKey === currentWeek && typeof data.weeklyScore === 'number' && Number.isFinite(data.weeklyScore)
            ? Math.max(0, data.weeklyScore)
            : 0,
        weeklyKey: typeof data.weeklyKey === 'string' ? data.weeklyKey : currentWeek,
        accountType,
        isAnonymous: false,
        updatedAtMs: typeof data.updatedAtMs === 'number' && Number.isFinite(data.updatedAtMs) ? data.updatedAtMs : 0,
      };
      const existing = byUid.get(entry.userId);
      if (existing) {
        mergedDuplicateCount += 1;
        const winner = pickPreferredEntry(existing, entry);
        const loser = winner === existing ? entry : existing;
        byUid.set(entry.userId, mergeTwoEntries(winner, loser));
      } else {
        byUid.set(entry.userId, entry);
      }
    }

    // 2. Merge duplicate rows sharing the exact same normalized non-generic displayName:
    //    - Always merge if either row is legacy (official row takes canonical priority)
    //    - Also merge two official rows if they share the same non-empty avatarUrl or one has 0 score
    const finalRows: LeaderboardEntry[] = [];
    const byNormName = new Map<string, number>();

    for (const row of byUid.values()) {
      const normName = normalizeNameKey(row.displayName);
      if (isGenericGuestName(normName)) {
        finalRows.push(row);
        continue;
      }
      const existingIdx = byNormName.get(normName);
      if (existingIdx !== undefined) {
        const existing = finalRows[existingIdx];
        const bothOfficialDifferentPeople =
          existing.accountType === 'official' &&
          row.accountType === 'official' &&
          existing.totalTingles > 0 &&
          row.totalTingles > 0 &&
          Boolean(existing.avatarUrl) &&
          Boolean(row.avatarUrl) &&
          existing.avatarUrl !== row.avatarUrl;
        if (bothOfficialDifferentPeople) {
          finalRows.push(row);
          continue;
        }
        mergedDuplicateCount += 1;
        const winner = pickPreferredEntry(existing, row);
        const loser = winner === existing ? row : existing;
        finalRows[existingIdx] = mergeTwoEntries(winner, loser);
      } else {
        byNormName.set(normName, finalRows.length);
        finalRows.push(row);
      }
    }

    const filtered = finalRows
      .filter((row) => (mode === 'weekly' ? row.weeklyScore > 0 : true))
      .sort((a, b) => {
        if (mode === 'weekly') {
          if (b.weeklyScore !== a.weeklyScore) return b.weeklyScore - a.weeklyScore;
          return b.totalTingles - a.totalTingles;
        }
        if (sortField === 'wins') {
          if (b.wins !== a.wins) return b.wins - a.wins;
          return b.totalTingles - a.totalTingles;
        }
        if (sortField === 'level') {
          if (b.level !== a.level) return b.level - a.level;
          return b.totalTingles - a.totalTingles;
        }
        if (b.totalTingles !== a.totalTingles) return b.totalTingles - a.totalTingles;
        return b.wins - a.wins;
      });

    const legacyCount = filtered.filter((r) => r.accountType === 'legacy').length;
    return { entries: filtered, excludedGuestCount, mergedDuplicateCount, legacyCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchLeaderboard(
  mode: 'global' | 'weekly',
  sortField: 'totalTingles' | 'wins' | 'level'
): Promise<LeaderboardEntry[]> {
  const res = await fetchLeaderboardWithMeta(mode, sortField);
  return res.entries;
}

// ================= TRANSACTIONAL PLAYER MARKETPLACE =================
export async function fetchMarketListings(myUid?: string | null): Promise<{
  active: MarketListing[];
  unclaimedSales: MarketListing[];
}> {
  const path = MARKET_COL;
  try {
    const qActive = query(
      collection(db, MARKET_COL),
      where('status', '==', 'active'),
      limit(50)
    );
    const snapActive = await getDocs(qActive);
    const active: MarketListing[] = snapActive.docs
      .map((d) => mapListingDoc(d.id, d.data()))
      .sort((a, b) => b.createdAt - a.createdAt);

    let unclaimedSales: MarketListing[] = [];
    if (myUid) {
      const qSold = query(
        collection(db, MARKET_COL),
        where('sellerId', '==', myUid),
        where('status', '==', 'sold'),
        limit(25)
      );
      const snapSold = await getDocs(qSold);
      unclaimedSales = snapSold.docs
        .map((d) => mapListingDoc(d.id, d.data()))
        .filter((l) => !l.sellerClaimed);
    }

    return { active, unclaimedSales };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function mapListingDoc(id: string, data: Record<string, unknown>): MarketListing {
  return {
    id,
    sellerId: String(data.sellerId || ''),
    sellerName: filterSafeDisplayName(
      typeof data.sellerName === 'string' ? data.sellerName : '',
      'Bạn Nhỏ Spa'
    ).name,
    sellerCharId:
      typeof data.sellerCharId === 'string' && data.sellerCharId.trim()
        ? data.sellerCharId.trim()
        : undefined,
    sellerCharStyle: data.sellerCharStyle ? normalizeCharacterStyle(data.sellerCharStyle) : undefined,
    sellerViewAngle: data.sellerViewAngle ? normalizeViewAngle(data.sellerViewAngle) : undefined,
    itemId: String(data.itemId || ''),
    price: typeof data.price === 'number' ? data.price : 0,
    status:
      data.status === 'sold' || data.status === 'cancelled' ? data.status : 'active',
    buyerId: String(data.buyerId || ''),
    sellerClaimed: Boolean(data.sellerClaimed),
    createdAt: typeof data.createdAtMs === 'number' ? data.createdAtMs : Date.now(),
  };
}

/**
 * Atomic listing creation: removes item from seller's inventory so no duplication occurs.
 */
export async function createMarketListing(
  uid: string,
  sellerName: string,
  itemId: string,
  price: number,
  sellerLook?: {
    charId?: string;
    charStyle?: CharacterStyle;
    viewAngle?: CharacterViewAngle;
  }
): Promise<{
  nextOwned: string[];
  nextEquipped: GameState['equipped'];
}> {
  const itemDef = SHOP_ITEM_MAP[itemId];
  if (!itemDef) {
    throw new Error('Vật phẩm không hợp lệ trên hệ thống.');
  }
  if (!isTradableCosmeticItem(itemDef)) {
    throw new Error('Chợ chỉ trao đổi phụ kiện/trang trí thẩm mỹ — không trao đổi vật phẩm tăng sức mạnh online.');
  }
  const bounds = getMarketPriceBounds(itemDef.price);
  const rawPrice = Math.round(Number(price));
  if (!Number.isFinite(rawPrice) || rawPrice < bounds.min || rawPrice > bounds.max) {
    throw new Error(`Giá đăng bán cần trong khoảng ${bounds.min} – ${bounds.max} Coin để tránh giá ảo nhé!`);
  }
  const safeSellerName = filterSafeDisplayName(sellerName, 'Bạn Nhỏ Spa').name;

  const saveRef = doc(db, SAVES_COL, uid);
  const listingRef = doc(collection(db, MARKET_COL));

  try {
    return await runTransaction(db, async (txn) => {
      const saveSnap = await txn.get(saveRef);
      if (!saveSnap.exists()) {
        throw new Error('Cần lưu dữ liệu trước khi đăng bán.');
      }
      const data = saveSnap.data();
      const owned: string[] = Array.isArray(data.ownedItems) ? data.ownedItems : [];
      if (!owned.includes(itemId)) {
        throw new Error('Bạn không sở hữu vật phẩm này.');
      }

      const nextOwned = owned.filter((x) => x !== itemId);
      const nextHead = data.equippedHead === itemId ? '' : String(data.equippedHead || '');
      const nextSkin = data.equippedSkin === itemId ? '' : String(data.equippedSkin || '');
      const nextCostume = data.equippedCostume === itemId ? '' : String(data.equippedCostume || '');
      const nextSkill = String(data.equippedSkill || '');
      const nextDecor = Array.isArray(data.equippedDecor)
        ? data.equippedDecor.filter((x: string) => x !== itemId)
        : [];

      txn.update(saveRef, {
        ownedItems: nextOwned,
        equippedHead: nextHead,
        equippedSkin: nextSkin,
        equippedCostume: nextCostume,
        equippedDecor: nextDecor,
        updatedAt: serverTimestamp(),
      });

      txn.set(listingRef, {
        sellerId: uid,
        sellerName: safeSellerName.slice(0, 28),
        sellerCharId: sellerLook?.charId || 'mai',
        sellerCharStyle: normalizeCharacterStyle(sellerLook?.charStyle),
        sellerViewAngle: normalizeViewAngle(sellerLook?.viewAngle),
        itemId,
        price: rawPrice,
        status: 'active',
        buyerId: '',
        sellerClaimed: false,
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const validSkill =
        nextSkill === 'speed' ||
        nextSkill === 'precision' ||
        nextSkill === 'combo' ||
        nextSkill === 'slow'
          ? nextSkill
          : null;

      return {
        nextOwned,
        nextEquipped: {
          head: nextHead || null,
          skin: nextSkin || null,
          costume: nextCostume || null,
          skill: validSkill,
          decor: nextDecor,
        },
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, MARKET_COL);
  }
}

/**
 * Atomic marketplace purchase:
 * - Verifies listing is active & not own item
 * - Verifies buyer balance >= price & buyer doesn't already own item
 * - Deducts coins, grants item, marks listing sold with sellerClaimed=false
 * - Records buyer coin ledger entry
 */
export async function buyMarketListing(
  buyerUid: string,
  listingId: string,
  itemName: string
): Promise<{ nextCoins: number; nextOwned: string[] }> {
  const buyerRef = doc(db, SAVES_COL, buyerUid);
  const listingRef = doc(db, MARKET_COL, listingId);
  const txRef = doc(db, SAVES_COL, buyerUid, 'transactions', `mkt_buy_${listingId}`);

  try {
    return await runTransaction(db, async (txn) => {
      const listingSnap = await txn.get(listingRef);
      if (!listingSnap.exists()) throw new Error('Tin rao không còn tồn tại.');
      const listing = listingSnap.data();
      if (listing.status !== 'active') throw new Error('Vật phẩm đã được mua hoặc hủy.');
      if (listing.sellerId === buyerUid) throw new Error('Không thể tự mua vật phẩm của mình.');

      const itemDef = SHOP_ITEM_MAP[String(listing.itemId)];
      if (!itemDef || !isTradableCosmeticItem(itemDef)) {
        throw new Error('Tin rao này không thuộc nhóm phụ kiện thẩm mỹ hợp lệ.');
      }
      const bounds = getMarketPriceBounds(itemDef.price);

      const buyerSnap = await txn.get(buyerRef);
      if (!buyerSnap.exists()) throw new Error('Cần lưu tài khoản trước khi mua.');
      const buyer = buyerSnap.data();
      const price = Math.max(1, Math.round(Number(listing.price) || 0));
      if (price < bounds.min || price > bounds.max) {
        throw new Error('Giá tin rao vượt giới hạn an toàn nên giao dịch đã được chặn.');
      }
      const curCoins = Math.max(0, Math.round(Number(buyer.coins) || 0));
      if (curCoins < price) {
        throw new Error(`Bạn chưa đủ Coin (cần ${price} Coin, đang có ${curCoins} Coin).`);
      }

      const curOwned: string[] = Array.isArray(buyer.ownedItems) ? buyer.ownedItems : [];
      if (curOwned.includes(String(listing.itemId))) {
        throw new Error('Bạn đã sở hữu vật phẩm này rồi!');
      }

      const nextCoins = curCoins - price;
      const nextOwned = [...curOwned, String(listing.itemId)];

      txn.update(buyerRef, {
        coins: nextCoins,
        ownedItems: nextOwned,
        updatedAt: serverTimestamp(),
      });

      txn.update(listingRef, {
        status: 'sold',
        buyerId: buyerUid,
        sellerClaimed: false,
        updatedAt: serverTimestamp(),
      });

      txn.set(txRef, {
        ownerId: buyerUid,
        type: 'market_buy',
        amount: -price,
        balanceAfter: nextCoins,
        reason: `Mua chợ: ${itemName}`.slice(0, 100),
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });

      return { nextCoins, nextOwned };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${MARKET_COL}/${listingId}`);
  }
}

export async function cancelMarketListing(
  sellerUid: string,
  listingId: string
): Promise<string[]> {
  const sellerRef = doc(db, SAVES_COL, sellerUid);
  const listingRef = doc(db, MARKET_COL, listingId);

  try {
    return await runTransaction(db, async (txn) => {
      const listingSnap = await txn.get(listingRef);
      if (!listingSnap.exists()) throw new Error('Tin rao không còn tồn tại.');
      const listing = listingSnap.data();
      if (listing.sellerId !== sellerUid || listing.status !== 'active') {
        throw new Error('Không thể hủy tin rao này.');
      }

      const sellerSnap = await txn.get(sellerRef);
      if (!sellerSnap.exists()) throw new Error('Không tìm thấy dữ liệu người chơi.');
      const owned: string[] = Array.isArray(sellerSnap.data().ownedItems)
        ? sellerSnap.data().ownedItems
        : [];
      const itemId = String(listing.itemId);
      const nextOwned = owned.includes(itemId) ? owned : [...owned, itemId];

      txn.update(sellerRef, {
        ownedItems: nextOwned,
        updatedAt: serverTimestamp(),
      });
      txn.update(listingRef, {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
      return nextOwned;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${MARKET_COL}/${listingId}`);
  }
}

/**
 * Escrow payout claim: seller atomically claims Coin proceeds once a buyer purchases their listing.
 */
export async function claimSellerPayout(
  sellerUid: string,
  listingId: string,
  itemName: string
): Promise<number> {
  const sellerRef = doc(db, SAVES_COL, sellerUid);
  const listingRef = doc(db, MARKET_COL, listingId);
  const txRef = doc(db, SAVES_COL, sellerUid, 'transactions', `mkt_sell_${listingId}`);

  try {
    return await runTransaction(db, async (txn) => {
      const listingSnap = await txn.get(listingRef);
      if (!listingSnap.exists()) throw new Error('Không tìm thấy giao dịch.');
      const listing = listingSnap.data();
      if (
        listing.sellerId !== sellerUid ||
        listing.status !== 'sold' ||
        listing.sellerClaimed === true
      ) {
        throw new Error('Khoản tiền này đã được nhận hoặc không hợp lệ.');
      }

      const sellerSnap = await txn.get(sellerRef);
      if (!sellerSnap.exists()) throw new Error('Không tìm thấy tài khoản.');
      const curCoins = Math.max(0, Math.round(Number(sellerSnap.data().coins) || 0));
      const price = Math.max(1, Math.round(Number(listing.price) || 0));
      const nextCoins = curCoins + price;

      txn.update(sellerRef, {
        coins: nextCoins,
        updatedAt: serverTimestamp(),
      });
      txn.update(listingRef, {
        sellerClaimed: true,
        updatedAt: serverTimestamp(),
      });
      txn.set(txRef, {
        ownerId: sellerUid,
        type: 'market_sell',
        amount: price,
        balanceAfter: nextCoins,
        reason: `Bán chợ: ${itemName}`.slice(0, 100),
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });
      return nextCoins;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${MARKET_COL}/${listingId}`);
  }
}
