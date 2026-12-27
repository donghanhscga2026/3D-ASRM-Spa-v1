import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Lock, Sparkles } from 'lucide-react';
import { SHOP_ITEMS } from '../data/gameData';
import { canUnlockByPlaying, getItemUnlockRequirement } from '../data/education';
import { GameState, ScreenId, ShopCategory, ShopItem } from '../types/game';

interface ShopScreenProps {
  state: GameState;
  onUnlockItem: (id: string) => void;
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
  onUnlockItem,
  onToggleEquip,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<ShopCategory>('head');

  const isEquipped = (item: ShopItem): boolean => {
    if (item.cat === 'head') return state.equipped.head === item.id;
    if (item.cat === 'skin') return state.equipped.skin === item.id;
    if (item.cat === 'costume') return state.equipped.costume === item.id;
    if (item.cat === 'skill') return Boolean(item.skillId && state.equipped.skill === item.skillId);
    return state.equipped.decor.includes(item.id);
  };

  const visibleItems = SHOP_ITEMS.filter((item) => item.cat === activeTab);

  return (
    <section className="animate-screen-reveal relative z-10 flex-1 overflow-y-auto px-4 py-6 md:px-10 flex flex-col items-center justify-center">
      <div className="w-full max-w-[980px] flex flex-col items-center">
        <div className="text-center mb-4">
          <h2
            className="text-3xl md:text-4xl font-bold text-violet-950 mb-1.5 flex items-center justify-center gap-2"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <Sparkles className="h-7 w-7 text-pink-500" />
            Tủ đồ sưu tập
          </h2>
          <p className="text-sm md:text-base text-slate-600 max-w-xl mx-auto">
            Tất cả phụ kiện và trang phục đều <strong>mở khóa miễn phí</strong> bằng cách vui chơi và hoàn thành buổi Spa — không mua bán, không trao đổi.
          </p>
        </div>

        {/* Interactive segmented filter tabs */}
        <div className="inline-flex flex-wrap justify-center items-center gap-1 rounded-full bg-white/90 p-1.5 border border-white shadow-sm mb-6">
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

        {/* Collection Grid */}
        <div className="grid w-full grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-7">
          {visibleItems.map((item) => {
            const owned = state.ownedItems.includes(item.id);
            const eq = isEquipped(item);
            const req = getItemUnlockRequirement(item.reqLevel);
            const readyToUnlock = canUnlockByPlaying(
              item.reqLevel,
              state.level,
              state.sessionsCompleted
            );
            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between gap-3 rounded-2xl p-5 text-center border-2 transition-all ${
                  eq
                    ? 'bg-gradient-to-b from-white to-emerald-50/90 border-emerald-400 shadow-[0_8px_20px_rgba(16,185,129,0.16)]'
                    : 'bg-white/94 border-white shadow-[0_6px_18px_rgba(76,29,149,0.08)] hover:-translate-y-0.5'
                }`}
              >
                <div className="flex h-16 items-center justify-center text-5xl drop-shadow-sm select-none">
                  {item.icon}
                </div>
                <div>
                  <h3 className="text-base font-bold text-violet-950">{item.name}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.desc}</p>
                </div>
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-violet-700">
                    {owned ? (
                      eq ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <Check className="h-4 w-4" /> Đang sử dụng
                        </span>
                      ) : (
                        'Đã có trong tủ đồ'
                      )
                    ) : (
                      <span className={readyToUnlock ? 'text-emerald-700' : 'text-slate-500'}>
                        {req.label}
                      </span>
                    )}
                  </div>
                  {!owned ? (
                    <button
                      type="button"
                      disabled={!readyToUnlock}
                      onClick={() => onUnlockItem(item.id)}
                      className={`w-full inline-flex items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-bold transition-all cursor-pointer ${
                        readyToUnlock
                          ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-sm hover:brightness-105'
                          : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {readyToUnlock ? (
                        <>
                          <Sparkles className="h-4 w-4" />
                          Mở khóa miễn phí
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          Chơi thêm để mở
                        </>
                      )}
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
                      Mặc thử ngay
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-center gap-3">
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
            onClick={() => onNavigate('chars')}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-6 py-2.5 text-sm font-bold text-white shadow-[0_8px_20px_rgba(139,92,246,0.3)] hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
          >
            Vào chơi ngay
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
};
