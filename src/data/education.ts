import { SpaStepId } from '../types/game';

export interface DailyLesson {
  id: string;
  icon: string;
  title: string;
  content: string;
  category: string;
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
];

export function pickLesson(seed: number): DailyLesson {
  const safe = Math.abs(Math.floor(seed));
  return DAILY_LESSONS[safe % DAILY_LESSONS.length];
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
  const norm = normalizeForFilter(raw);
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
