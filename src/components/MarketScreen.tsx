import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Store,
  Package,
  Coins,
  RefreshCw,
  Tag,
  Check,
  XCircle,
  ShieldCheck,
  PiggyBank,
} from 'lucide-react';
import { CHARACTERS, SHOP_ITEM_MAP, SHOP_ITEMS } from '../data/gameData';
import {
  COIN_DISCLAIMER,
  FINANCE_TIPS,
  getMarketPriceBounds,
  isTradableCosmeticItem,
} from '../data/education';
import {
  normalizeCharacterStyle,
  normalizeViewAngle,
  pickDeterministicCharId,
} from '../lib/characterStyles';
import {
  buyMarketListing,
  cancelMarketListing,
  claimSellerPayout,
  createMarketListing,
  fetchMarketListings,
} from '../lib/socialService';
import { sanitizeUserError } from '../lib/authHelpers';
import { useModalA11y } from '../lib/useModalA11y';
import { GameState, MarketListing, ScreenId } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';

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
  const [sellStep, setSellStep] = useState<'edit' | 'confirm'>('edit');
  const [sellPrice, setSellPrice] = useState('120');
  const [pendingBuyListing, setPendingBuyListing] = useState<MarketListing | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const buyDialogRef = useModalA11y<HTMLDivElement>(
    Boolean(pendingBuyListing),
    () => setPendingBuyListing(null)
  );
  const sellDialogRef = useModalA11y<HTMLDivElement>(
    Boolean(sellItemId),
    () => {
      setSellItemId(null);
      setSellStep('edit');
    }
  );

  const financeTip = useMemo(
    () => FINANCE_TIPS[(listings.length + state.ownedItems.length) % FINANCE_TIPS.length],
    [listings.length, state.ownedItems.length]
  );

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

  const handleConfirmBuy = async () => {
    const listing = pendingBuyListing;
    if (!listing) return;
    if (!userUid) {
      setPendingBuyListing(null);
      onRequestAuth();
      return;
    }
    const item = SHOP_ITEM_MAP[listing.itemId];
    setBusyId(listing.id);
    setPendingBuyListing(null);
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
      setErrorMsg(sanitizeUserError(err, 'Mua vật phẩm chưa thành công.'));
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
      setErrorMsg(sanitizeUserError(err, 'Không thể hủy tin rao.'));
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
      setErrorMsg(sanitizeUserError(err, 'Chưa thể nhận tiền bán.'));
    } finally {
      setBusyId(null);
    }
  };

  const sellItemDef = sellItemId ? SHOP_ITEM_MAP[sellItemId] : null;
  const sellBounds = getMarketPriceBounds(sellItemDef?.price || 100);
  const parsedSellPrice = Math.round(Number(sellPrice) || 0);
  const sellPriceValid =
    parsedSellPrice >= sellBounds.min && parsedSellPrice <= sellBounds.max;

  const handleSubmitSell = async () => {
    if (!userUid || !sellItemId || !sellItemDef) return onRequestAuth();
    if (!isTradableCosmeticItem(sellItemDef)) {
      setErrorMsg('Chợ an toàn chỉ cho phép trao đổi phụ kiện làm đẹp — không bán vật phẩm tăng sức mạnh online.');
      return;
    }
    const numericPrice = Math.max(sellBounds.min, Math.min(sellBounds.max, parsedSellPrice));
    setBusyId(sellItemId);
    setErrorMsg(null);
    try {
      const { nextOwned, nextEquipped } = await createMarketListing(
        userUid,
        state.displayName || userDisplayName || 'Bạn Nhỏ Spa',
        sellItemId,
        numericPrice,
        {
          charId: state.selectedChar,
          charStyle: normalizeCharacterStyle(state.characterStyle),
          viewAngle: normalizeViewAngle(state.viewAngle),
        }
      );
      onSyncFromMarket(
        {
          ownedItems: nextOwned,
          equipped: nextEquipped,
        },
        `Đã đăng bán ${sellItemDef.name} giá ${numericPrice} Coin!`
      );
      setSellItemId(null);
      setSellStep('edit');
      await loadMarket();
    } catch (err) {
      setErrorMsg(sanitizeUserError(err, 'Đăng bán chưa thành công.'));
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

  const buyItemDef = pendingBuyListing ? SHOP_ITEM_MAP[pendingBuyListing.itemId] : null;
  const buyBasePrice = buyItemDef?.price || 0;

  return (
    <section className="animate-screen-reveal relative z-10 flex-1 w-full max-w-full min-w-0 overflow-y-auto overflow-x-clip px-3.5 py-5 md:px-8 flex flex-col items-center">
      <div className="w-full max-w-[980px]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h2
              className="text-3xl font-bold text-violet-950 flex items-center gap-2"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Store className="h-7 w-7 text-pink-500" />
              Chợ trao đổi & Kho đồ
            </h2>
            <p className="text-xs md:text-sm text-slate-600">
              Học cách so sánh giá, đặt giá vừa phải và mua bán bằng Coin nội bộ an toàn cho bạn nhỏ.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-200 px-3.5 py-1.5 text-sm font-extrabold text-amber-900 tabular-nums">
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

        {/* Child-safe Financial Education & Anti-Scam Banner */}
        <div className="mb-4 grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-950">
            <PiggyBank className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">{financeTip}</div>
              <div className="text-[11px] text-amber-800 mt-0.5">{COIN_DISCLAIMER}</div>
            </div>
          </div>
          <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5 text-xs text-emerald-950">
            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Chợ an toàn · Trần giá ≤ giá gốc Cửa hàng</div>
              <div className="text-[11px] text-emerald-800 mt-0.5">
                Chỉ trao đổi phụ kiện trang trí (không bán vật phẩm tăng sức mạnh). Luôn có bước xác nhận &amp; so sánh giá gốc.
              </div>
            </div>
          </div>
        </div>

        {/* Auth Gate Notice */}
        {!userUid && (
          <div className="mb-4 rounded-2xl border border-sky-300 bg-sky-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-semibold text-sky-950">
              Bạn cần có hồ sơ (đăng nhập Google/Email hoặc tạo phiên khách Online) để xem và trao đổi trên Chợ.
            </div>
            <button
              type="button"
              onClick={onRequestAuth}
              className="rounded-full bg-sky-600 px-4 py-1.5 text-xs font-bold text-white cursor-pointer"
            >
              Mở hồ sơ ngay
            </button>
          </div>
        )}

        {/* Escrow Unclaimed Sales Payout Banner */}
        {unclaimedSales.length > 0 && (
          <div className="mb-4 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 space-y-2">
            <div className="text-xs font-extrabold text-emerald-900">
              🎉 Bạn có {unclaimedSales.length} vật phẩm đã bán thành công! Bấm để nhận Coin về Sổ tiết kiệm:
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
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs md:text-sm font-bold cursor-pointer ${
              tab === 'market' ? 'bg-gradient-to-r from-pink-500 to-violet-500 text-white' : 'text-slate-600'
            }`}
          >
            <Store className="h-4 w-4" />
            Chợ Online ({listings.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('inventory')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs md:text-sm font-bold cursor-pointer ${
              tab === 'inventory' ? 'bg-gradient-to-r from-sky-500 to-indigo-500 text-white' : 'text-slate-600'
            }`}
          >
            <Package className="h-4 w-4" />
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
                  Hiện chưa có phụ kiện nào đang rao bán trên Chợ
                </div>
                <p className="text-xs text-slate-500 mb-3">
                  Bạn có thể mở tab <strong>Kho đồ</strong> để đăng bán phụ kiện làm đẹp với giá hợp lý cho bạn bè!
                </p>
                <button
                  type="button"
                  onClick={() => setTab('inventory')}
                  className="rounded-full bg-violet-600 px-5 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  Mở Kho đồ của tôi
                </button>
              </div>
            ) : (
              listings.map((listing) => {
                const it = SHOP_ITEM_MAP[listing.itemId];
                const isMine = userUid === listing.sellerId;
                const alreadyOwned = state.ownedItems.includes(listing.itemId);
                const shopPrice = it?.price || 0;
                const cheaper = shopPrice > 0 && listing.price < shopPrice;
                const pricier = shopPrice > 0 && listing.price > shopPrice;
                return (
                  <div
                    key={listing.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl bg-white/95 border border-purple-100 p-4 shadow-sm"
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-pink-50 text-3xl">
                        {it?.icon || '🎁'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-extrabold text-violet-950 truncate">
                          {it?.name || listing.itemId}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 min-w-0">
                          {(() => {
                            const validIds = CHARACTERS.map((c) => c.id);
                            const sellerCharId =
                              listing.sellerCharId && validIds.includes(listing.sellerCharId)
                                ? listing.sellerCharId
                                : pickDeterministicCharId(listing.sellerId, validIds);
                            const sellerChar =
                              CHARACTERS.find((c) => c.id === sellerCharId) || CHARACTERS[0];
                            return (
                              <div className="h-5 w-5 rounded-full overflow-hidden border border-white shadow-sm shrink-0">
                                <CharacterAvatar
                                  character={sellerChar}
                                  style={normalizeCharacterStyle(listing.sellerCharStyle)}
                                  angle={normalizeViewAngle(listing.sellerViewAngle)}
                                />
                              </div>
                            );
                          })()}
                          <span className="truncate">
                            Người bán: <strong>{listing.sellerName}</strong>
                          </span>
                        </div>
                        {shopPrice > 0 && (
                          <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] font-bold">
                            <span className="text-slate-500 tabular-nums">
                              Giá gốc Cửa hàng: {shopPrice.toLocaleString('vi-VN')} Coin
                            </span>
                            {cheaper && (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">
                                Rẻ hơn Cửa hàng!
                              </span>
                            )}
                            {pricier && (
                              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-rose-700">
                                Cao hơn Cửa hàng
                              </span>
                            )}
                          </div>
                        )}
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
                          onClick={() => setPendingBuyListing(listing)}
                          className="rounded-full bg-gradient-to-r from-amber-400 to-amber-500 px-4 py-1.5 text-xs font-bold text-amber-950 hover:brightness-105 cursor-pointer disabled:opacity-50"
                        >
                          {alreadyOwned ? 'Đã có' : busyId === listing.id ? 'Đang mua...' : 'Xem & mua'}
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
                  Hãy ghé Cửa hàng phụ kiện hoặc Chợ trao đổi để sưu tầm món đồ yêu thích nhé!
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('shop')}
                  className="rounded-full bg-pink-500 px-5 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  Tới Cửa hàng phụ kiện
                </button>
              </div>
            ) : (
              ownedItemsList.map((item) => {
                const eq = isEquipped(item.id);
                const tradable = isTradableCosmeticItem(item);
                const bounds = getMarketPriceBounds(item.price);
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
                        <div className="text-[10px] font-semibold text-slate-500 mt-1 tabular-nums">
                          Giá gốc Cửa hàng: {item.price.toLocaleString('vi-VN')} Coin
                        </div>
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
                        disabled={!tradable}
                        title={
                          tradable
                            ? `Đăng bán (${bounds.min}–${bounds.max} Coin)`
                            : 'Không giao dịch vật phẩm tăng sức mạnh online'
                        }
                        onClick={() => {
                          if (!tradable) return;
                          if (!userUid) return onRequestAuth();
                          setSellItemId(item.id);
                          setSellStep('edit');
                          setSellPrice(String(bounds.suggested));
                        }}
                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-bold ${
                          tradable
                            ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 cursor-pointer'
                            : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        <Tag className="h-3.5 w-3.5" />
                        {tradable ? 'Đăng bán' : 'Không giao dịch'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Buy Confirmation Modal */}
        {pendingBuyListing && (
          <div
            className="fixed inset-0 z-[95] flex items-center justify-center bg-violet-950/55 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Xác nhận mua trên Chợ trao đổi"
          >
            <div
              ref={buyDialogRef}
              className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border-2 border-purple-100 text-center space-y-4"
            >
              <div className="text-5xl select-none">{buyItemDef?.icon || '🎁'}</div>
              <div>
                <h3 className="text-lg font-extrabold text-violet-950">
                  Xác nhận mua trên Chợ: {buyItemDef?.name || pendingBuyListing.itemId}
                </h3>
                <p className="text-xs text-slate-500 mt-1 flex items-center justify-center gap-1.5">
                  {(() => {
                    const validIds = CHARACTERS.map((c) => c.id);
                    const sellerCharId =
                      pendingBuyListing.sellerCharId && validIds.includes(pendingBuyListing.sellerCharId)
                        ? pendingBuyListing.sellerCharId
                        : pickDeterministicCharId(pendingBuyListing.sellerId, validIds);
                    const sellerChar =
                      CHARACTERS.find((c) => c.id === sellerCharId) || CHARACTERS[0];
                    return (
                      <span className="inline-block h-5 w-5 rounded-full overflow-hidden border border-white shadow-sm shrink-0">
                        <CharacterAvatar
                          character={sellerChar}
                          style={normalizeCharacterStyle(pendingBuyListing.sellerCharStyle)}
                          angle={normalizeViewAngle(pendingBuyListing.sellerViewAngle)}
                        />
                      </span>
                    );
                  })()}
                  <span>
                    Người bán: <strong>{pendingBuyListing.sellerName}</strong>
                  </span>
                </p>
              </div>

              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs space-y-1.5 text-left tabular-nums">
                <div className="flex justify-between font-bold text-violet-950">
                  <span>Giá trên Chợ</span>
                  <span className="text-amber-800">
                    {pendingBuyListing.price.toLocaleString('vi-VN')} Coin
                  </span>
                </div>
                {buyBasePrice > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Giá gốc Cửa hàng</span>
                    <span>
                      {buyBasePrice.toLocaleString('vi-VN')} Coin{' '}
                      {pendingBuyListing.price < buyBasePrice
                        ? `(tiết kiệm ${(buyBasePrice - pendingBuyListing.price).toLocaleString('vi-VN')})`
                        : pendingBuyListing.price > buyBasePrice
                          ? `(cao hơn ${(pendingBuyListing.price - buyBasePrice).toLocaleString('vi-VN')})`
                          : '(bằng giá)'}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-slate-700">
                  <span>Coin hiện có</span>
                  <span>{state.coins.toLocaleString('vi-VN')} Coin</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-amber-200 font-extrabold">
                  <span>Còn lại sau khi mua</span>
                  <span
                    className={
                      state.coins >= pendingBuyListing.price ? 'text-emerald-700' : 'text-rose-600'
                    }
                  >
                    {state.coins >= pendingBuyListing.price
                      ? `${(state.coins - pendingBuyListing.price).toLocaleString('vi-VN')} Coin`
                      : `Thiếu ${(pendingBuyListing.price - state.coins).toLocaleString('vi-VN')} Coin`}
                  </span>
                </div>
              </div>

              {buyBasePrice > 0 && pendingBuyListing.price > buyBasePrice && (
                <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  Lưu ý nhỏ: Giá này đang cao hơn Cửa hàng phụ kiện! Bạn có thể mua ở Cửa hàng để tiết kiệm hơn.
                </p>
              )}

              {state.coins < pendingBuyListing.price && (
                <p className="text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2">
                  Chưa đủ Coin — không vay mượn nhé! Hãy tiết kiệm thêm rồi quay lại.
                </p>
              )}

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingBuyListing(null)}
                  className="flex-1 min-h-[42px] rounded-full border-2 border-slate-200 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Để sau
                </button>
                <button
                  type="button"
                  disabled={state.coins < pendingBuyListing.price}
                  onClick={() => void handleConfirmBuy()}
                  className="flex-1 min-h-[42px] rounded-full bg-gradient-to-r from-amber-400 to-amber-500 py-2.5 text-xs font-bold text-amber-950 shadow-sm hover:brightness-105 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  Xác nhận mua
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Sell Modal (2-step: Set Price -> Confirm) */}
        {sellItemId && sellItemDef && (
          <div
            className="fixed inset-0 z-[95] flex items-center justify-center bg-violet-950/55 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Đăng bán phụ kiện trên Chợ"
          >
            <div
              ref={sellDialogRef}
              className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border-2 border-purple-100"
            >
              <div className="text-center mb-3">
                <div className="text-4xl mb-1">{sellItemDef.icon}</div>
                <h3 className="text-base font-extrabold text-violet-950">
                  {sellStep === 'edit' ? 'Đăng bán' : 'Xác nhận đăng bán'}: {sellItemDef.name}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  Giá gốc Cửa hàng: <strong>{sellItemDef.price.toLocaleString('vi-VN')} Coin</strong>
                </p>
              </div>

              {sellStep === 'edit' ? (
                <>
                  <p className="text-xs text-slate-600 mb-3 bg-purple-50 rounded-xl p-2.5">
                    Mức giá an toàn (không cao hơn giá gốc Cửa hàng): <strong>{sellBounds.min} – {sellBounds.max} Coin</strong> (gợi ý:{' '}
                    <strong>{sellBounds.suggested} Coin</strong>).
                  </p>
                  <label className="block text-xs font-bold text-violet-900 mb-1">
                    Nhập giá muốn bán ({sellBounds.min} – {sellBounds.max} Coin)
                  </label>
                  <input
                    type="number"
                    min={sellBounds.min}
                    max={sellBounds.max}
                    value={sellPrice}
                    onChange={(e) => setSellPrice(e.target.value)}
                    className="w-full rounded-xl border-2 border-purple-200 px-3 py-2 text-sm font-bold text-amber-800 mb-2 focus:outline-none focus:border-pink-400"
                  />
                  {!sellPriceValid && (
                    <p className="text-[11px] font-semibold text-rose-600 mb-3">
                      Vui lòng nhập giá từ {sellBounds.min} đến {sellBounds.max} Coin nhé.
                    </p>
                  )}
                  <div className="flex gap-2 mt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSellItemId(null);
                        setSellStep('edit');
                      }}
                      className="flex-1 rounded-full border-2 border-slate-200 py-2 text-xs font-bold text-slate-600 cursor-pointer"
                    >
                      Đóng
                    </button>
                    <button
                      type="button"
                      disabled={!sellPriceValid}
                      onClick={() => setSellStep('confirm')}
                      className="flex-1 rounded-full bg-gradient-to-r from-amber-400 to-amber-500 py-2 text-xs font-bold text-amber-950 cursor-pointer disabled:opacity-45"
                    >
                      Tiếp tục xem lại
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs space-y-1.5 tabular-nums mb-3">
                    <div className="flex justify-between font-bold text-violet-950">
                      <span>Giá đăng bán</span>
                      <span className="text-amber-800">{parsedSellPrice.toLocaleString('vi-VN')} Coin</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Giá gốc Cửa hàng</span>
                      <span>{sellItemDef.price.toLocaleString('vi-VN')} Coin</span>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-amber-200 font-extrabold text-emerald-700">
                      <span>Bạn nhận khi có bạn mua</span>
                      <span>+{parsedSellPrice.toLocaleString('vi-VN')} Coin</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 mb-4">
                    Vật phẩm sẽ tạm rời khỏi kho đồ khi đang rao bán để tránh nhân đôi. Bạn có thể bấm hủy bán bất kỳ lúc nào để lấy lại.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSellStep('edit')}
                      className="flex-1 rounded-full border-2 border-slate-200 py-2 text-xs font-bold text-slate-600 cursor-pointer"
                    >
                      Sửa giá
                    </button>
                    <button
                      type="button"
                      disabled={busyId === sellItemId}
                      onClick={() => void handleSubmitSell()}
                      className="flex-1 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 py-2 text-xs font-bold text-white cursor-pointer"
                    >
                      Xác nhận đăng bán
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-3 pb-2">
          <button
            type="button"
            onClick={() => onNavigate('shop')}
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-5 py-2.5 text-sm font-semibold text-violet-900 shadow-sm hover:bg-purple-50 cursor-pointer"
          >
            Xem giá Cửa hàng
          </button>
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
