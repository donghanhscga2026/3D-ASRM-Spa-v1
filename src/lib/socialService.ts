import {
  addDoc,
  collection,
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
  CoinTransaction,
  GameState,
  LeaderboardEntry,
  MarketListing,
} from '../types/game';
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
    avatarUrl: '/src/assets/images/anime_magic_portrait_1798389485462.jpg',
    level: 12,
    totalTingles: 18450,
    wins: 14,
    matchesPlayed: 19,
    weeklyScore: 4250,
    weeklyKey: getCurrentWeekKey(),
    isSample: true,
  },
  {
    userId: 'sample_2',
    displayName: 'Minh Thư (MẪU)',
    avatarUrl: '/src/assets/images/pixar_mai_portrait_1798388492186.jpg',
    level: 9,
    totalTingles: 12300,
    wins: 8,
    matchesPlayed: 14,
    weeklyScore: 3100,
    weeklyKey: getCurrentWeekKey(),
    isSample: true,
  },
  {
    userId: 'sample_3',
    displayName: 'Bảo Vy (MẪU)',
    avatarUrl: '/src/assets/images/anime_elf_portrait_1798389485199.jpg',
    level: 7,
    totalTingles: 8920,
    wins: 5,
    matchesPlayed: 11,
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
export async function syncLeaderboardEntry(
  uid: string,
  state: GameState,
  displayName: string,
  avatarUrl: string
): Promise<void> {
  const path = `${LEADERBOARD_COL}/${uid}`;
  try {
    await setDoc(
      doc(db, LEADERBOARD_COL, uid),
      {
        userId: uid,
        displayName: (displayName || state.displayName || 'Người chơi Spa').trim().slice(0, 32),
        avatarUrl: (avatarUrl || '').slice(0, 260),
        level: Math.max(1, Math.min(999, Math.round(state.level))),
        totalTingles: Math.max(0, Math.round(state.totalTingles)),
        wins: Math.max(0, Math.round(state.wins)),
        matchesPlayed: Math.max(0, Math.round(state.matchesPlayed)),
        weeklyScore: Math.max(0, Math.round(state.weeklyScore)),
        weeklyKey: state.weeklyKey || getCurrentWeekKey(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Could not sync leaderboard:', error);
  }
}

export async function fetchLeaderboard(
  mode: 'global' | 'weekly',
  sortField: 'totalTingles' | 'wins' | 'level'
): Promise<LeaderboardEntry[]> {
  const path = LEADERBOARD_COL;
  try {
    const field = mode === 'weekly' ? 'weeklyScore' : sortField;
    const q = query(collection(db, LEADERBOARD_COL), orderBy(field, 'desc'), limit(50));
    const snap = await getDocs(q);
    const currentWeek = getCurrentWeekKey();
    const list: LeaderboardEntry[] = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          userId: d.id,
          displayName: typeof data.displayName === 'string' ? data.displayName : 'Người chơi',
          avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : '',
          level: typeof data.level === 'number' ? data.level : 1,
          totalTingles: typeof data.totalTingles === 'number' ? data.totalTingles : 0,
          wins: typeof data.wins === 'number' ? data.wins : 0,
          matchesPlayed: typeof data.matchesPlayed === 'number' ? data.matchesPlayed : 0,
          weeklyScore:
            data.weeklyKey === currentWeek && typeof data.weeklyScore === 'number'
              ? data.weeklyScore
              : 0,
          weeklyKey: typeof data.weeklyKey === 'string' ? data.weeklyKey : currentWeek,
        };
      })
      .filter((row) => (mode === 'weekly' ? row.weeklyScore > 0 : true));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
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
    sellerName: String(data.sellerName || 'Người chơi'),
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
  price: number
): Promise<{
  nextOwned: string[];
  nextEquipped: GameState['equipped'];
}> {
  const cleanPrice = Math.max(10, Math.min(50000, Math.round(price)));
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
        sellerName: sellerName.slice(0, 32) || 'Người chơi',
        itemId,
        price: cleanPrice,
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
  const txRef = doc(collection(db, SAVES_COL, buyerUid, 'transactions'));

  try {
    return await runTransaction(db, async (txn) => {
      const listingSnap = await txn.get(listingRef);
      if (!listingSnap.exists()) throw new Error('Tin rao không còn tồn tại.');
      const listing = listingSnap.data();
      if (listing.status !== 'active') throw new Error('Vật phẩm đã được mua hoặc hủy.');
      if (listing.sellerId === buyerUid) throw new Error('Không thể tự mua vật phẩm của mình.');

      const buyerSnap = await txn.get(buyerRef);
      if (!buyerSnap.exists()) throw new Error('Cần lưu tài khoản trước khi mua.');
      const buyer = buyerSnap.data();
      const price = Math.max(1, Math.round(Number(listing.price) || 0));
      const curCoins = Math.max(0, Math.round(Number(buyer.coins) || 0));
      if (curCoins < price) throw new Error(`Bạn chưa đủ Coin (cần ${price} Coin).`);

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
  const txRef = doc(collection(db, SAVES_COL, sellerUid, 'transactions'));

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
