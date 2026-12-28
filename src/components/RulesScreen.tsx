import React from 'react';
import { ArrowLeft, ArrowRight, History, ShieldCheck } from 'lucide-react';
import { RULES_LIST } from '../data/gameData';
import { CHARACTER_SAFETY_CHECKLIST } from '../data/education';
import { BUILD_CHANGELOG, BUILD_LABEL } from '../lib/buildInfo';
import { ScreenId } from '../types/game';

interface RulesScreenProps {
  onNavigate: (screen: ScreenId) => void;
}

export const RulesScreen: React.FC<RulesScreenProps> = ({ onNavigate }) => {
  return (
    <section className="animate-screen-reveal relative z-10 flex-1 w-full max-w-full min-w-0 overflow-y-auto overflow-x-clip px-3.5 py-5 md:px-8 flex flex-col items-center justify-start">
      <div className="w-full max-w-[920px] min-w-0">
        <div className="text-center mb-5">
          <h2
            className="text-3xl md:text-4xl font-bold text-violet-950 mb-1.5"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Hướng dẫn vui chơi &amp; An toàn
          </h2>
          <p className="text-sm md:text-base text-slate-600">
            Chăm sóc nhẹ nhàng, học điều hay mỗi ngày và vui chơi an toàn cùng bạn bè
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-5">
          {RULES_LIST.map((rule) => (
            <div
              key={rule.num}
              className="flex items-start gap-3.5 rounded-3xl bg-white/90 border border-white p-4 md:p-5 shadow-[0_8px_24px_rgba(76,29,149,0.08)] min-w-0"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-300 to-violet-400 text-sm font-bold text-white shadow-sm">
                {rule.num}
              </div>
              <div className="min-w-0">
                <h3 className="text-[15px] font-bold text-violet-950 mb-1">{rule.title}</h3>
                <p className="text-[13px] leading-relaxed text-slate-600">{rule.desc}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Character & Community Safety Checklist */}
        <div className="mb-5 rounded-3xl bg-emerald-50/85 border border-emerald-200 p-4 md:p-5 shadow-sm">
          <h3 className="text-sm md:text-base font-extrabold text-emerald-950 flex items-center gap-1.5 mb-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Tiêu chuẩn an toàn hình ảnh &amp; cộng đồng (áp dụng cho cả 3 phong cách)
          </h3>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-1 text-xs text-emerald-950/90 list-disc pl-4 leading-relaxed">
            {CHARACTER_SAFETY_CHECKLIST.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>

        {/* In-game kid-friendly Changelog */}
        <div className="mb-5 rounded-3xl bg-white/92 border border-purple-100 p-4 md:p-5 shadow-[0_8px_24px_rgba(76,29,149,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm md:text-base font-extrabold text-violet-950 flex items-center gap-1.5">
              <History className="h-4 w-4 text-violet-600" />
              Nhật ký cập nhật gần đây
            </h3>
            <span className="rounded-md bg-purple-50 border border-purple-200 px-2.5 py-0.5 font-mono text-[11px] font-bold text-violet-800">
              {BUILD_LABEL}
            </span>
          </div>
          <div className="space-y-3">
            {BUILD_CHANGELOG.map((entry) => (
              <div
                key={entry.version}
                className="rounded-2xl bg-purple-50/55 border border-purple-100 px-3.5 py-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                  <span className="text-xs font-extrabold text-violet-950">
                    {entry.title}
                  </span>
                  <span className="font-mono text-[10px] font-bold text-violet-700">
                    {entry.version} · {entry.date}
                  </span>
                </div>
                <ul className="list-disc pl-4 space-y-0.5 text-xs text-slate-700 leading-snug">
                  {entry.items.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pb-3">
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
