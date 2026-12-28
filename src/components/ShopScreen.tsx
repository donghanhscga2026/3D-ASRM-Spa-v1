import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Coins, PiggyBank, ShoppingBag, Store, ShieldCheck } from 'lucide-react';
import { SHOP_ITEMS } from '../data/gameData';
import { COIN_DISCLAIMER, FINANCE_TIPS, isTradableCosmeticItem } from '../data/education';
import { useModalA11y } from '../lib/useModalA11y';
import { GameState, ScreenId, ShopCategory, ShopItem } from '../types/game';

interface ShopScreenProps {
  state: GameState;
  onBuyItem: (id: string) => void;
  onToggleEquip: (id: string) => void;
  onNavigate: (screen: ScreenId) => void;
}

const TABS: { id: ShopCategory; label: string }[] = [
  { id: 'head', label: 'Phụ kiện tóc' },
  { id: 'decor', label: 'Trang trí Spa' },
  { id: 'skin', label: 'Hiệu ứng' },
  { id: 'costume', label: 'Trang phục' },
  { id: 'skill', label: 'Thẻ vui chơi' },
];

export const ShopScreen: React.FC<ShopScreenProps> = ({
  state,
  onBuyItem,
  onToggleEquip,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<ShopCategory>('head');
  const [pendingBuyItem, setPendingBuyItem] = useState<ShopItem | null>(null);
  const buyDialogRef = useModalA11y<HTMLDivElement>(
    Boolean(pendingBuyItem),
    () => setPendingBuyItem(null)
  );

  const tip = useMemo(
    () => FINANCE_TIPS[(state.ownedItems.length + state.sessionsCompleted) % FINANCE_TIPS.length],
    [state.ownedItems.length, state.sessionsCompleted]
  );

  const isEquipped = (item: ShopItem): boolean => {
    if (item.cat === 'head') return state.equipped.head === item.id;
    if (item.cat === 'skin') return state.equipped.skin === item.id;
    if (item.cat === 'costume') return state.equipped.costume === item.id;
    if (item.cat === 'skill') return Boolean(item.skillId && state.equipped.skill === item.skillId);
    return state.equipped.decor.includes(item.id);
  };

  const visibleItems = SHOP_ITEMS.filter((item) => item.cat === activeTab);

  return (
    <section className="animate-screen-reveal relative z-10 flex-1 w-full max-w-full min-w-0 overflow-y-auto overflow-x-clip px-3.5 py-5 md:px-8 flex flex-col items-center">
      <div className="w-full max-w-[980px] flex flex-col items-center">
        <div className="text-center mb-3">
          <h2
            className="text-3xl md:text-4xl font-bold text-violet-950 mb-1.5 flex items-center justify-center gap-2"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <ShoppingBag className="h-7 w-7 text-pink-500" />
            Cửa hàng phụ kiện
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl mx-auto">
            Mua sắm thông minh bằng Coin nội bộ. Những món bạn đã mở khóa trước đây vẫn luôn thuộc về bạn!
          </p>
        </div>

        {/* Disclaimer + Balance + Tip Strip */}
        <div className="w-full grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2.5 mb-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-950">
            <PiggyBank className="h-4.5 w-4.5 text-amber-600 shrink-0" />
            <div className="space-y-0.5">
              <div className="font-bold">{tip}</div>
              <div className="text-[11px] text-amber-800">{COIN_DISCLAIMER}</div>
            </div>
          </div>
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-amber-200 bg-white px-4 py-2.5 shadow-sm shrink-0">
            <Coins className="h-5 w-5 text-amber-500" />
            <span className="text-base font-black text-amber-800 tabular-nums">
              {state.coins.toLocaleString('vi-VN')} Coin
            </span>
          </div>
        </div>

        {/* Interactive segmented filter tabs */}
        <div className="inline-flex flex-wrap justify-center items-center gap-1 rounded-full bg-white/90 p-1.5 border border-white shadow-sm mb-5">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-full px-4 py-2 text-xs md:text-sm font-bold whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-pink-500 to-violet-500 text-white shadow-sm'
                    : 'text-slate-600 hover:text-violet-950'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Shop Grid */}
        <div className="grid w-full grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-7">
          {visibleItems.map((item) => {
            const owned = state.ownedItems.includes(item.id);
            const eq = isEquipped(item);
            const levelLocked = state.level < Math.max(1, item.reqLevel || 1);
            const canAfford = state.coins >= item.price;
            const cosmeticOnly = isTradableCosmeticItem(item);
            const shortage = Math.max(0, item.price - state.coins);
            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between gap-3 rounded-2xl p-5 text-center border-2 transition-all ${
                  eq
                    ? 'bg-gradient-to-b from-white to-emerald-50/90 border-emerald-400 shadow-[0_8px_20px_rgba(16,185,129,0.16)]'
                    : levelLocked && !owned
                      ? 'bg-slate-50/95 border-slate-200'
                      : 'bg-white/94 border-white shadow-[0_6px_18px_rgba(76,29,149,0.08)] hover:-translate-y-0.5'
                }`}
              >
                <div>
                  <div className="flex h-16 items-center justify-center text-5xl drop-shadow-sm select-none">
                    {item.icon}
                  </div>
                  <h3 className="text-base font-bold text-violet-950 mt-1">{item.name}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.desc}</p>
                  {levelLocked && !owned && (
                    <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-200 px-2.5 py-0.5 text-[10px] font-bold text-violet-800">
                      Yêu cầu Cấp {item.reqLevel} (đang Cấp {state.level})
                    </span>
                  )}
                  {!cosmeticOnly && (
                    <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[10px] font-bold text-sky-800">
                      <ShieldCheck className="h-3 w-3 shrink-0" />
                      Thuần trang trí · Không tăng sức mạnh
                    </span>
                  )}
                </div>
                <div className="space-y-2.5">
                  <div className="text-xs font-bold tabular-nums">
                    {owned ? (
                      eq ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <Check className="h-4 w-4" /> Đang trang bị
                        </span>
                      ) : (
                        <span className="text-violet-700">Đã sở hữu</span>
                      )
                    ) : (
                      <div className="space-y-0.5">
                        <div className="text-sm font-black text-amber-700">
                          {item.price.toLocaleString('vi-VN')} Coin
                        </div>
                        {!canAfford && !levelLocked && (
                          <div className="text-[11px] font-semibold text-slate-500">
                            Tiết kiệm thêm {shortage.toLocaleString('vi-VN')} Coin nhé
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {!owned ? (
                    <button
                      type="button"
                      disabled={levelLocked}
                      onClick={() => setPendingBuyItem(item)}
                      className={`w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-bold transition-all ${
                        levelLocked
                          ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                          : canAfford
                            ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-amber-950 shadow-sm hover:brightness-105 cursor-pointer'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer'
                      }`}
                    >
                      <Coins className="h-4 w-4" />
                      {levelLocked
                        ? `Mở ở Cấp ${item.reqLevel}`
                        : canAfford
                          ? 'Mua bằng Coin'
                          : 'Xem giá & mục tiêu'}
                    </button>
                  ) : eq ? (
                    <button
                      type="button"
                      onClick={() => onToggleEquip(item.id)}
                      className="w-full rounded-full border-2 border-emerald-300 bg-white py-2.5 text-sm font-bold text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                    >
                      Tháo ra
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onToggleEquip(item.id)}
                      className="w-full rounded-full bg-gradient-to-r from-pink-500 to-violet-500 py-2.5 text-sm font-bold text-white shadow-sm hover:brightness-105 transition-all cursor-pointer"
                    >
                      Trang bị
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pb-2">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-5 py-2.5 text-sm font-semibold text-violet-900 shadow-sm hover:bg-purple-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại
          </button>
          <button
            type="button"
            onClick={() => onNavigate('market')}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-5 py-2.5 text-sm font-bold text-amber-900 shadow-sm hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Store className="h-4 w-4 text-amber-600" />
            Ghé Chợ trao đổi
          </button>
          <button
            type="button"
            onClick={() => onNavigate('chars')}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-6 py-2.5 text-sm font-bold text-white shadow-[0_8px_20px_rgba(139,92,246,0.3)] hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
          >
            Vào chơi ngay
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Buy Confirmation Dialog */}
      {pendingBuyItem && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-violet-950/55 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận mua phụ kiện"
        >
          <div
            ref={buyDialogRef}
            className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border-2 border-purple-100 text-center space-y-4"
          >
            <div className="text-5xl select-none">{pendingBuyItem.icon}</div>
            <div>
              <h3 className="text-lg font-extrabold text-violet-950">
                Xác nhận mua: {pendingBuyItem.name}
              </h3>
              <p className="text-xs text-slate-600 mt-1">{pendingBuyItem.desc}</p>
            </div>

            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs space-y-1.5 text-left tabular-nums">
              <div className="flex justify-between font-bold text-violet-950">
                <span>Giá tại Cửa hàng</span>
                <span className="text-amber-800">{pendingBuyItem.price.toLocaleString('vi-VN')} Coin</span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>Coin hiện có</span>
                <span>{state.coins.toLocaleString('vi-VN')} Coin</span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-amber-200 font-extrabold">
                <span>Còn lại sau khi mua</span>
                <span
                  className={
                    state.coins >= pendingBuyItem.price ? 'text-emerald-700' : 'text-rose-600'
                  }
                >
                  {state.coins >= pendingBuyItem.price
                    ? `${(state.coins - pendingBuyItem.price).toLocaleString('vi-VN')} Coin`
                    : `Thiếu ${(pendingBuyItem.price - state.coins).toLocaleString('vi-VN')} Coin`}
                </span>
              </div>
            </div>

            {state.coins < pendingBuyItem.price ? (
              <p className="text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2">
                Chưa đủ Coin — không vay mượn nhé! Bạn hãy chơi thêm buổi Spa hoặc nhận quà ngày để tiết kiệm đủ Coin.
              </p>
            ) : (
              <p className="text-[11px] text-slate-500">
                Mẹo nhỏ: Hãy suy nghĩ xem bạn có thật sự thích món đồ này trước khi bấm xác nhận nhé!
              </p>
            )}

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setPendingBuyItem(null)}
                className="flex-1 min-h-[42px] rounded-full border-2 border-slate-200 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Để sau
              </button>
              <button
                type="button"
                disabled={
                  state.coins < pendingBuyItem.price ||
                  state.level < Math.max(1, pendingBuyItem.reqLevel || 1)
                }
                onClick={() => {
                  const id = pendingBuyItem.id;
                  setPendingBuyItem(null);
                  onBuyItem(id);
                }}
                className="flex-1 min-h-[42px] rounded-full bg-gradient-to-r from-amber-400 to-amber-500 py-2.5 text-xs font-bold text-amber-950 shadow-sm hover:brightness-105 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Xác nhận mua
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
