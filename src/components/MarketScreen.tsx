import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Store,
  Package,
  Coins,
  RefreshCw,
  Tag,
  Check,
  XCircle,
} from 'lucide-react';
import { SHOP_ITEM_MAP, SHOP_ITEMS } from '../data/gameData';
import {
  buyMarketListing,
  cancelMarketListing,
  claimSellerPayout,
  createMarketListing,
  fetchMarketListings,
} from '../lib/socialService';
import { GameState, MarketListing, ScreenId } from '../types/game';

interface MarketScreenProps {
  state: GameState;
  userUid: string | null;
  userDisplayName: string | null;
  onSyncFromMarket: (patch: Partial<GameState>, toastMsg: string) => void;
  onToggleEquip: (itemId: string) => void;
  onRequestAuth: () => void;
  onNavigate: (screen: ScreenId) => void;
}

export const MarketScreen: React.FC<MarketScreenProps> = ({
  state,
  userUid,
  userDisplayName,
  onSyncFromMarket,
  onToggleEquip,
  onRequestAuth,
  onNavigate,
}) => {
  const [tab, setTab] = useState<'market' | 'inventory'>('market');
  const [listings, setListings] = useState<MarketListing[]>([]);
  const [unclaimedSales, setUnclaimedSales] = useState<MarketListing[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sellItemId, setSellItemId] = useState<string | null>(null);
  const [sellPrice, setSellPrice] = useState('120');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadMarket = async () => {
    if (!userUid) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchMarketListings(userUid);
      setListings(res.active);
      setUnclaimedSales(res.unclaimedSales);
    } catch {
      setErrorMsg('Chưa thể tải chợ trao đổi. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMarket();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userUid]);

  const handleBuy = async (listing: MarketListing) => {
    if (!userUid) return onRequestAuth();
    const item = SHOP_ITEM_MAP[listing.itemId];
    setBusyId(listing.id);
    setErrorMsg(null);
    try {
      const { nextCoins, nextOwned } = await buyMarketListing(
        userUid,
        listing.id,
        item?.name || listing.itemId
      );
      onSyncFromMarket(
        { coins: nextCoins, ownedItems: nextOwned },
        `Đã mua ${item?.name || listing.itemId} trên Chợ (-${listing.price} Coin)!`
      );
      await loadMarket();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Mua vật phẩm chưa thành công.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (listing: MarketListing) => {
    if (!userUid) return;
    setBusyId(listing.id);
    setErrorMsg(null);
    try {
      const nextOwned = await cancelMarketListing(userUid, listing.id);
      onSyncFromMarket(
        { ownedItems: nextOwned },
        'Đã hủy tin rao và nhận lại vật phẩm về kho!'
      );
      await loadMarket();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể hủy tin rao.');
    } finally {
      setBusyId(null);
    }
  };

  const handleClaimSale = async (listing: MarketListing) => {
    if (!userUid) return;
    const item = SHOP_ITEM_MAP[listing.itemId];
    setBusyId(listing.id);
    setErrorMsg(null);
    try {
      const nextCoins = await claimSellerPayout(
        userUid,
        listing.id,
        item?.name || listing.itemId
      );
      onSyncFromMarket(
        { coins: nextCoins },
        `Đã nhận +${listing.price} Coin từ bán ${item?.name || listing.itemId}!`
      );
      await loadMarket();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Chưa thể nhận tiền bán.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitSell = async () => {
    if (!userUid || !sellItemId) return onRequestAuth();
    const numericPrice = Math.max(10, Math.min(50000, Math.round(Number(sellPrice) || 100)));
    setBusyId(sellItemId);
    setErrorMsg(null);
    try {
      await createMarketListing(
        userUid,
        state.displayName || userDisplayName || 'Người chơi Spa',
        sellItemId,
        numericPrice
      );
      const nextOwned = state.ownedItems.filter((x) => x !== sellItemId);
      onSyncFromMarket(
        {
          ownedItems: nextOwned,
          equipped: {
            head: state.equipped.head === sellItemId ? null : state.equipped.head,
            skin: state.equipped.skin === sellItemId ? null : state.equipped.skin,
            costume: state.equipped.costume === sellItemId ? null : state.equipped.costume,
            skill: state.equipped.skill,
            decor: state.equipped.decor.filter((d) => d !== sellItemId),
          },
        },
        `Đã đăng bán vật phẩm giá ${numericPrice} Coin!`
      );
      setSellItemId(null);
      await loadMarket();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Đăng bán chưa thành công.');
    } finally {
      setBusyId(null);
    }
  };

  const ownedItemsList = SHOP_ITEMS.filter((it) => state.ownedItems.includes(it.id));

  const isEquipped = (id: string) => {
    const it = SHOP_ITEM_MAP[id];
    if (!it) return false;
    if (it.cat === 'head') return state.equipped.head === id;
    if (it.cat === 'skin') return state.equipped.skin === id;
    if (it.cat === 'costume') return state.equipped.costume === id;
    if (it.cat === 'skill') return state.equipped.skill === it.skillId;
    return state.equipped.decor.includes(id);
  };

  return (
    <section className="animate-screen-reveal relative z-10 flex-1 overflow-y-auto px-4 py-6 md:px-10 flex flex-col items-center">
      <div className="w-full max-w-[980px]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2
              className="text-3xl font-bold text-violet-950 flex items-center gap-2"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Store className="h-7 w-7 text-pink-500" />
              Chợ trao đổi & Kho đồ
            </h2>
            <p className="text-xs md:text-sm text-slate-600">
              Giao dịch vật phẩm trực tiếp với người chơi khác bằng Coin (giao dịch nguyên tử chống nhân đôi)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-extrabold text-amber-900 tabular-nums">
              <Coins className="h-4 w-4 text-amber-500" />
              {state.coins.toLocaleString('vi-VN')} Coin
            </span>
            {userUid && (
              <button
                type="button"
                onClick={loadMarket}
                className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-white px-3 py-1.5 text-xs font-bold text-violet-900 hover:bg-purple-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Làm mới
              </button>
            )}
          </div>
        </div>

        {/* Auth Gate Notice */}
        {!userUid && (
          <div className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-semibold text-amber-950">
              Cần đăng nhập tài khoản để mua bán trên Chợ online. Bạn vẫn xem và trang bị Kho đồ cá nhân bình thường.
            </div>
            <button
              type="button"
              onClick={onRequestAuth}
              className="rounded-full bg-amber-500 px-4 py-1.5 text-xs font-bold text-white cursor-pointer"
            >
              Đăng nhập ngay
            </button>
          </div>
        )}

        {/* Escrow Unclaimed Sales Payout Banner */}
        {unclaimedSales.length > 0 && (
          <div className="mb-4 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 space-y-2">
            <div className="text-xs font-extrabold text-emerald-900">
              🎉 Bạn có {unclaimedSales.length} vật phẩm đã bán thành công! Bấm để nhận Coin:
            </div>
            <div className="flex flex-wrap gap-2">
              {unclaimedSales.map((s) => {
                const it = SHOP_ITEM_MAP[s.itemId];
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() => handleClaimSale(s)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    {it?.icon} Nhận +{s.price} Coin ({it?.name || s.itemId})
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* Tabs */}
        <div className="inline-flex rounded-full bg-white p-1 border border-purple-100 shadow-sm mb-5">
          <button
            type="button"
            onClick={() => setTab('market')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold cursor-pointer ${
              tab === 'market' ? 'bg-gradient-to-r from-pink-500 to-violet-500 text-white' : 'text-slate-600'
            }`}
          >
            <Store className="h-3.5 w-3.5" />
            Chợ Online ({listings.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('inventory')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold cursor-pointer ${
              tab === 'inventory' ? 'bg-gradient-to-r from-sky-500 to-indigo-500 text-white' : 'text-slate-600'
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            Kho đồ ({ownedItemsList.length})
          </button>
        </div>

        {/* Market Tab */}
        {tab === 'market' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
            {loading ? (
              <div className="col-span-full py-10 text-center text-sm text-slate-500">
                Đang tải danh sách rao bán...
              </div>
            ) : listings.length === 0 ? (
              <div className="col-span-full rounded-3xl border border-dashed border-purple-200 bg-white/80 p-8 text-center">
                <div className="text-sm font-bold text-violet-950 mb-1">
                  Hiện chưa có vật phẩm nào đang rao bán trên Chợ
                </div>
                <p className="text-xs text-slate-500 mb-3">
                  Hãy mở tab <strong>Kho đồ</strong> để đăng bán phụ kiện/trang phục/thẻ kỹ năng bạn sở hữu!
                </p>
                <button
                  type="button"
                  onClick={() => setTab('inventory')}
                  className="rounded-full bg-violet-600 px-4 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  Mở Kho đồ của tôi
                </button>
              </div>
            ) : (
              listings.map((listing) => {
                const it = SHOP_ITEM_MAP[listing.itemId];
                const isMine = userUid === listing.sellerId;
                const alreadyOwned = state.ownedItems.includes(listing.itemId);
                return (
                  <div
                    key={listing.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl bg-white/95 border border-purple-100 p-4 shadow-sm"
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-pink-50 text-3xl">
                        {it?.icon || '🎁'}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-violet-950 truncate">
                          {it?.name || listing.itemId}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          Người bán: <strong>{listing.sellerName}</strong>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">
                          {it?.desc || 'Vật phẩm trao đổi'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-purple-100">
                      <span className="text-sm font-black text-amber-700 tabular-nums">
                        {listing.price.toLocaleString('vi-VN')} Coin
                      </span>
                      {isMine ? (
                        <button
                          type="button"
                          disabled={busyId === listing.id}
                          onClick={() => handleCancel(listing)}
                          className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Hủy bán
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === listing.id || alreadyOwned}
                          onClick={() => handleBuy(listing)}
                          className="rounded-full bg-gradient-to-r from-amber-400 to-amber-500 px-4 py-1.5 text-xs font-bold text-amber-950 hover:brightness-105 cursor-pointer disabled:opacity-50"
                        >
                          {alreadyOwned ? 'Đã có' : busyId === listing.id ? 'Đang mua...' : 'Mua ngay'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
            {ownedItemsList.length === 0 ? (
              <div className="col-span-full rounded-3xl border border-dashed border-purple-200 bg-white/80 p-8 text-center">
                <div className="text-sm font-bold text-violet-950 mb-1">Kho đồ đang trống</div>
                <p className="text-xs text-slate-500 mb-3">
                  Hãy ghé Cửa hàng hoặc Chợ online để sở hữu phụ kiện, trang phục và thẻ kỹ năng!
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('shop')}
                  className="rounded-full bg-pink-500 px-4 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  Tới Cửa hàng
                </button>
              </div>
            ) : (
              ownedItemsList.map((item) => {
                const eq = isEquipped(item.id);
                return (
                  <div
                    key={item.id}
                    className={`flex flex-col justify-between gap-3 rounded-2xl border-2 p-4 ${
                      eq ? 'bg-emerald-50/70 border-emerald-400' : 'bg-white/95 border-white shadow-sm'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-purple-50 text-3xl">
                        {item.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-violet-950">{item.name}</div>
                        <p className="text-[11px] text-slate-600 mt-0.5">{item.desc}</p>
                        {eq && (
                          <span className="mt-1 inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-700">
                            <Check className="h-3 w-3" /> Đang trang bị
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-purple-100">
                      <button
                        type="button"
                        onClick={() => onToggleEquip(item.id)}
                        className="flex-1 rounded-full bg-violet-600 py-1.5 text-xs font-bold text-white hover:bg-violet-700 cursor-pointer"
                      >
                        {eq ? 'Tháo ra' : 'Trang bị'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!userUid) return onRequestAuth();
                          setSellItemId(item.id);
                          setSellPrice(String(Math.max(50, Math.round(item.price * 0.8))));
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                      >
                        <Tag className="h-3.5 w-3.5" />
                        Đăng bán
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Sell Modal */}
        {sellItemId && (
          <div className="fixed inset-0 z-[95] flex items-center justify-center bg-violet-950/50 p-4">
            <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl border border-purple-100">
              <h3 className="text-base font-extrabold text-violet-950 mb-1">
                Đăng bán: {SHOP_ITEM_MAP[sellItemId]?.name}
              </h3>
              <p className="text-xs text-slate-500 mb-3">
                Vật phẩm sẽ tạm rời khỏi kho đồ khi đang rao bán để tránh nhân đôi. Bạn có thể hủy bất kỳ lúc nào.
              </p>
              <label className="block text-xs font-bold text-violet-900 mb-1">
                Giá bán (10 - 50.000 Coin)
              </label>
              <input
                type="number"
                min={10}
                max={50000}
                value={sellPrice}
                onChange={(e) => setSellPrice(e.target.value)}
                className="w-full rounded-xl border border-purple-200 px-3 py-2 text-sm font-bold text-amber-800 mb-4"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSellItemId(null)}
                  className="flex-1 rounded-full border border-slate-200 py-2 text-xs font-bold text-slate-600 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={busyId === sellItemId}
                  onClick={handleSubmitSell}
                  className="flex-1 rounded-full bg-gradient-to-r from-amber-400 to-amber-500 py-2 text-xs font-bold text-amber-950 cursor-pointer"
                >
                  Xác nhận đăng
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-5 py-2.5 text-sm font-semibold text-violet-900 shadow-sm hover:bg-purple-50 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại
          </button>
        </div>
      </div>
    </section>
  );
};
