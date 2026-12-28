import { SpaStepId } from '../types/game';

export interface DailyLesson {
  id: string;
  icon: string;
  title: string;
  content: string;
  category: string;
}

export const COIN_DISCLAIMER =
  'Coin chỉ là điểm trong trò chơi — không đổi ra tiền thật, không nạp tiền thật, không quảng cáo.';

export const MARKET_ABS_MIN_PRICE = 10;
export const MARKET_ABS_MAX_PRICE = 1000;

export const PARENT_SHARE_WARNING_TEXT =
  'Lưu ý phụ huynh: Hãy kiểm tra nội dung trước khi chia sẻ ra ngoài. Trò chơi không gắn tên thật, email, ảnh Google hay thông tin cá nhân vào thẻ ảnh hoặc mã mời.';

export const CHARACTER_SAFETY_CHECKLIST = [
  'Nhân vật hư cấu minh họa (không dùng ảnh người thật hay trẻ em thật).',
  'Độ tuổi giả định 10–18 tuổi, trang phục kín đáo phù hợp lứa tuổi.',
  'Cả 3 phong cách (Người thật, Anime Nhật, Pixar 3D) giữ chung chuẩn an toàn học đường.',
  'Không xếp hạng hay thưởng điểm dựa trên ngoại hình, độ tuổi hay giới tính.',
];

export function isSafePublicAvatarUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  // Allow only bundled in-project illustration paths — never expose Google photoURL publicly!
  return trimmed.startsWith('/src/assets/images/') && !trimmed.includes('..');
}

export function sanitizePublicAvatarUrl(url: unknown): string {
  return isSafePublicAvatarUrl(url) ? String(url).trim().slice(0, 260) : '';
}

export function getMarketPriceBounds(basePrice: number): { min: number; max: number; suggested: number } {
  const safeBase = Math.max(20, Math.min(MARKET_ABS_MAX_PRICE, Math.round(basePrice || 100)));
  // Cap strictly at shop price so kids never overpay above store value on the safe market
  const max = safeBase;
  const min = Math.max(MARKET_ABS_MIN_PRICE, Math.min(max, Math.round(safeBase * 0.6)));
  const suggested = Math.max(min, Math.min(max, Math.round(safeBase * 0.8)));
  return { min, max, suggested };
}

export function isTradableCosmeticItem(item: { cat: string; id: string }): boolean {
  // Strictly cosmetic items only: accessories, room decor, visual effects, costumes.
  return (
    (item.cat === 'head' ||
      item.cat === 'decor' ||
      item.cat === 'skin' ||
      item.cat === 'costume') &&
    item.id !== 'fx_boost'
  );
}

export const STEP_TIPS: Record<SpaStepId, { icon: string; text: string }> = {
  cleanse: {
    icon: '🫧',
    text: 'Rửa tay sạch bằng xà phòng trước khi chạm lên mặt giúp da khỏe và tránh vi khuẩn nhé!',
  },
  extract: {
    icon: '💧',
    text: 'Uống đủ nước mỗi ngày giúp làn da tươi tắn, mịn màng và cơ thể tràn đầy năng lượng.',
  },
  mask: {
    icon: '😴',
    text: 'Ngủ sớm và ngủ đủ giấc là bí quyết tuyệt vời để da và trí não nghỉ ngơi khỏe mạnh.',
  },
  glow: {
    icon: '💛',
    text: 'Một nụ cười ấm áp, lời nói dịu dàng và sự kiên nhẫn khiến mọi người quanh ta đều vui!',
  },
};

export const DAILY_LESSONS: DailyLesson[] = [
  {
    id: 'handwash',
    icon: '🧼',
    category: 'Vệ sinh cá nhân',
    title: 'Đôi tay sạch là người bạn tốt',
    content:
      'Rửa tay kỹ với xà phòng trong 20 giây trước khi ăn, sau khi chơi và trước khi chăm sóc da mặt sẽ giúp xua tan vi khuẩn tinh nghịch.',
  },
  {
    id: 'water',
    icon: '💧',
    category: 'Sức khỏe mỗi ngày',
    title: 'Uống nước đều đặn nhé',
    content:
      'Cơ thể chúng mình cần nước mát mỗi ngày để tỉnh táo học bài, vui chơi dẻo dai và giữ cho làn da luôn tươi xinh.',
  },
  {
    id: 'sleep',
    icon: '🌙',
    category: 'Nghỉ ngơi đúng giờ',
    title: 'Giấc ngủ ngon giúp mình lớn khôn',
    content:
      'Đi ngủ đúng giờ và hạn chế nhìn màn hình trước khi ngủ giúp mắt được thư giãn, sáng dậy thật sảng khoái.',
  },
  {
    id: 'patience',
    icon: '🌱',
    category: 'Thói quen tốt',
    title: 'Kiên nhẫn làm mọi thứ đẹp hơn',
    content:
      'Dù làm sạch da hay giải một bài khó, chỉ cần bình tĩnh làm từng bước nhỏ một cách nhẹ nhàng thì kết quả sẽ thật tuyệt!',
  },
  {
    id: 'kindness',
    icon: '🤝',
    category: 'Yêu thương bạn bè',
    title: 'Lời khen làm ngày mới rực rỡ',
    content:
      'Một lời cổ vũ "Cố lên nhé!" hay "Bạn làm giỏi lắm!" có thể giúp bạn bè vui cả ngày. Chia sẻ niềm vui luôn nhân đôi hạnh phúc.',
  },
  {
    id: 'smile',
    icon: '😊',
    category: 'Tinh thần vui vẻ',
    title: 'Hít thở sâu khi thấy mệt',
    content:
      'Khi hồi hộp hoặc chưa làm đúng ý, hãy hít vào chậm rãi, thở ra nhẹ nhàng và thử lại nhé. Ai cũng học tốt hơn nhờ tập luyện!',
  },
  {
    id: 'sunlight',
    icon: '☀️',
    category: 'Bảo vệ làn da',
    title: 'Che nắng khi ra ngoài',
    content:
      'Đội mũ rộng vành và chơi dưới bóng râm lúc nắng gắt giúp bảo vệ làn da và đôi mắt luôn khỏe mạnh.',
  },
  {
    id: 'cleanroom',
    icon: '🧺',
    category: 'Gọn gàng sạch sẽ',
    title: 'Giữ khăn mặt luôn thơm tho',
    content:
      'Dùng khăn mặt sạch riêng của mình và phơi nơi thoáng gió sau mỗi lần rửa mặt giúp da luôn dễ chịu.',
  },
  {
    id: 'saving_goal',
    icon: '🐷',
    category: 'Học tiết kiệm Coin',
    title: 'Đặt mục tiêu trước khi mua',
    content:
      'Nếu bạn thích một món phụ kiện đẹp, hãy ghi nhớ giá Coin của nó và tiết kiệm dần sau mỗi buổi chơi thay vì tiêu hết ngay nhé!',
  },
  {
    id: 'compare_price',
    icon: '🔍',
    category: 'So sánh giá thông minh',
    title: 'So sánh giá Cửa hàng & Chợ',
    content:
      'Trước khi mua trên Chợ trao đổi, hãy xem giá gốc ở Cửa hàng để biết mức giá nào hợp lý và tiết kiệm nhất!',
  },
  {
    id: 'wait_patient',
    icon: '⏳',
    category: 'Kiên nhẫn chi tiêu',
    title: 'Suy nghĩ trước khi bấm mua',
    content:
      'Khi thấy món đồ xinh xắn, hãy dừng lại 5 giây và tự hỏi: "Mình có thật sự thích và còn đủ Coin dự phòng không?" để tránh mua vội.',
  },
  {
    id: 'share_kindness',
    icon: '🎁',
    category: 'Chia sẻ & trân trọng',
    title: 'Bán giá hợp lý giúp bạn cùng vui',
    content:
      'Khi đăng bán món đồ không dùng nữa trên Chợ, đặt giá vừa phải giúp bạn bè dễ sưu tầm hơn và ai cũng vui vẻ.',
  },
];

export const FINANCE_TIPS: string[] = [
  'Tiết kiệm một chút mỗi ngày sẽ giúp bạn mua được món đồ yêu thích mà vẫn còn dư Coin!',
  'Nhớ so sánh giá trên Chợ với giá gốc ở Cửa hàng trước khi quyết định mua nhé.',
  'Coin chỉ là điểm trong trò chơi — không bao giờ cần nạp tiền thật hay vay mượn.',
  'Dừng lại nghĩ vài giây trước khi mua giúp bạn tránh mua vội những món chưa thật cần.',
];

export function pickLesson(seed: number): DailyLesson {
  const safe = Math.abs(Math.floor(seed));
  return DAILY_LESSONS[safe % DAILY_LESSONS.length];
}

export interface DailyTheme {
  id: string;
  emoji: string;
  title: string;
  suggestion: string;
  badgeText: string;
}

export const DAILY_THEMES: DailyTheme[] = [
  {
    id: 'gentle_hands',
    emoji: '🤲',
    title: 'Bàn tay dịu dàng',
    suggestion: 'Hôm nay thử chăm sóc thật nhẹ nhàng, chậm rãi từng bước để nhân vật mỉm cười thật tươi nhé!',
    badgeText: 'Dịu dàng',
  },
  {
    id: 'save_coin',
    emoji: '🐷',
    title: 'Tiết kiệm Coin thông minh',
    suggestion: 'Trước khi mua món đồ xinh, hãy thử dừng lại 5 giây và cất một ít Coin vào Ống heo nhé!',
    badgeText: 'Tiết kiệm',
  },
  {
    id: 'share_kindness',
    emoji: '💌',
    title: 'Chia sẻ lời khen tốt đẹp',
    suggestion: 'Gửi một lời cổ vũ ấm áp khi chơi cùng bạn để cả phòng đều tràn ngập tiếng cười!',
    badgeText: 'Yêu thương',
  },
  {
    id: 'learn_word',
    emoji: '📖',
    title: 'Học một điều hay mới',
    suggestion: 'Đọc lướt qua mẹo chăm sóc da và vệ sinh cá nhân hôm nay để biết thêm một thói quen tốt.',
    badgeText: 'Học hỏi',
  },
  {
    id: 'drink_water',
    emoji: '💧',
    title: 'Nhắc mình uống đủ nước',
    suggestion: 'Sau mỗi buổi chơi thư giãn, đừng quên đứng dậy vươn vai và uống một ngụm nước mát nhé!',
    badgeText: 'Sức khỏe',
  },
  {
    id: 'patience',
    emoji: '🌱',
    title: 'Kiên nhẫn không vội vàng',
    suggestion: 'Làm từ từ từng bước nhỏ giúp mọi thứ đẹp hơn — chơi vui là điều quan trọng nhất!',
    badgeText: 'Kiên nhẫn',
  },
  {
    id: 'tidy_clean',
    emoji: '🧺',
    title: 'Gọn gàng & sạch sẽ',
    suggestion: 'Giữ khăn mặt, góc học tập và đôi tay sạch thơm sẽ giúp cả ngày thật dễ chịu.',
    badgeText: 'Sạch sẽ',
  },
];

function hashDateKey(dateKey: string): number {
  let h = 0;
  for (let i = 0; i < dateKey.length; i++) {
    h = (h * 31 + dateKey.charCodeAt(i)) % 100000;
  }
  return Math.abs(h);
}

export function getTodayTheme(dateKey?: string): DailyTheme {
  const now = new Date();
  const key =
    dateKey ||
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
  return DAILY_THEMES[hashDateKey(key) % DAILY_THEMES.length];
}

export function getTodayLesson(dateKey?: string): DailyLesson {
  const now = new Date();
  const key =
    dateKey ||
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
  return DAILY_LESSONS[hashDateKey(key) % DAILY_LESSONS.length];
}

export const SAFE_SUGGESTED_NAMES: string[] = [
  'Thỏ Bông',
  'Mây Nhỏ',
  'Nắng Mai',
  'Sao Sáng',
  'Hoa Đào',
  'Cá Heo',
  'Gấu Mật',
  'Bướm Xinh',
  'Hạt Đậu',
  'Cún Vui',
];

export const CHEER_PHRASES: { id: string; emoji: string; label: string }[] = [
  { id: 'c1', emoji: '🌟', label: 'Bạn giỏi lắm!' },
  { id: 'c2', emoji: '👏', label: 'Cố lên nhé!' },
  { id: 'c3', emoji: '💖', label: 'Dễ thương quá!' },
  { id: 'c4', emoji: '😊', label: 'Chơi vui ghê!' },
  { id: 'c5', emoji: '🤝', label: 'Cảm ơn bạn!' },
];

// Gentle Vietnamese + English profanity/unsafe-word blocklist for kids under 18
const BLOCKED_TERMS = [
  'dm',
  'dmm',
  'vcl',
  'vl',
  'cc',
  'clm',
  'dit',
  'địt',
  'đm',
  'đmm',
  'đéo',
  'deo',
  'lon',
  'lồn',
  'cac',
  'cặc',
  'buoi',
  'buồi',
  'chó',
  'ngu',
  'điên',
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'damn',
  'sex',
  'porn',
  'kill',
  'hate',
  'idiot',
  'stupid',
];

function normalizeForFilter(input: string): string {
  return input
    .toLowerCase()
    .replace(/[0-9._\-!@#$%^&*()+=\[\]{};:'",<>/?\\|`~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isInappropriateName(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  // Block personal contact info (emails, links, 8+ digit phone numbers) in public display names
  if (trimmed.includes('@') || /https?:\/\/|www\./i.test(trimmed) || /\d{8,}/.test(trimmed.replace(/[\s\-().]/g, ''))) {
    return true;
  }
  const norm = normalizeForFilter(trimmed);
  if (!norm) return false;
  const tokens = norm.split(' ');
  for (const word of BLOCKED_TERMS) {
    if (tokens.includes(word)) return true;
    if (word.length >= 4 && norm.includes(word)) return true;
  }
  return false;
}

export function filterSafeDisplayName(
  raw: string,
  fallback = 'Bạn Nhỏ Spa'
): { name: string; wasFiltered: boolean } {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 28);
  if (!cleaned) {
    return { name: fallback, wasFiltered: false };
  }
  if (isInappropriateName(cleaned)) {
    const pick = SAFE_SUGGESTED_NAMES[Math.floor(Math.random() * SAFE_SUGGESTED_NAMES.length)];
    return { name: pick, wasFiltered: true };
  }
  return { name: cleaned, wasFiltered: false };
}

export function getPositiveRankPraise(rank: number): string {
  if (rank === 1) return 'Tuyệt vời nhất! Bạn chăm sóc thật khéo và kiên nhẫn!';
  if (rank === 2) return 'Giỏi quá đi! Chỉ một chút nữa thôi, tinh thần thật đáng khen!';
  if (rank === 3) return 'Đáng yêu lắm! Bạn đã hoàn thành chăm sóc rất dịu dàng!';
  return 'Cố gắng tuyệt vời! Mỗi buổi chơi đều giúp bạn thêm khéo léo!';
}

export function getItemUnlockRequirement(reqLevel: number): {
  minLevel: number;
  minSessions: number;
  label: string;
} {
  if (reqLevel <= 1) {
    return {
      minLevel: 1,
      minSessions: 0,
      label: 'Quà tặng chào mừng · Mở miễn phí ngay!',
    };
  }
  const minSessions = Math.max(1, reqLevel - 1);
  return {
    minLevel: reqLevel,
    minSessions,
    label: `Đạt Cấp ${reqLevel} hoặc xong ${minSessions} buổi Spa`,
  };
}

export function canUnlockByPlaying(
  reqLevel: number,
  playerLevel: number,
  sessionsCompleted: number
): boolean {
  const req = getItemUnlockRequirement(reqLevel);
  return playerLevel >= req.minLevel || sessionsCompleted >= req.minSessions;
}
