import React from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { RULES_LIST } from '../data/gameData';
import { ScreenId } from '../types/game';

interface RulesScreenProps {
  onNavigate: (screen: ScreenId) => void;
}

export const RulesScreen: React.FC<RulesScreenProps> = ({ onNavigate }) => {
  return (
    <section className="animate-screen-reveal relative z-10 flex-1 w-full max-w-full min-w-0 overflow-y-auto overflow-x-clip px-3.5 py-6 md:px-8 flex flex-col items-center justify-center">
      <div className="w-full max-w-[880px]">
        <div className="text-center mb-7">
          <h2
            className="text-3xl md:text-4xl font-bold text-violet-950 mb-2"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Hướng dẫn vui chơi & An toàn
          </h2>
          <p className="text-sm md:text-base text-slate-600">
            Chăm sóc nhẹ nhàng, học điều hay mỗi ngày và vui chơi an toàn cùng bạn bè
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
          {RULES_LIST.map((rule) => (
            <div
              key={rule.num}
              className="flex items-start gap-4 rounded-3xl bg-white/90 border border-white p-5 md:p-6 shadow-[0_8px_24px_rgba(76,29,149,0.08)]"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-300 to-violet-400 text-base font-bold text-white shadow-sm">
                {rule.num}
              </div>
              <div>
                <h3 className="text-[15px] font-bold text-violet-950 mb-1">{rule.title}</h3>
                <p className="text-[13px] leading-relaxed text-slate-600">{rule.desc}</p>
              </div>
            </div>
          ))}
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
            Chọn nhân vật
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
};
