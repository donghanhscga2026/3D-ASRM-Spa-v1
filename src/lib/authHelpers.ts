export interface MappedAuthError {
  message: string;
  code: string | null;
}

/**
 * Maps Firebase Authentication errors into friendly Vietnamese suitable for kids and parents.
 * Never includes passwords or sensitive credentials. Keeps the raw Firebase error code separately for support.
 */
export function mapAuthErrorVi(err: unknown): MappedAuthError {
  const code =
    err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : null;

  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        code: 'AUTH_METHOD_OFF',
        message:
          'Cách đăng nhập này hiện đang tạm bảo trì. Bạn có thể đăng nhập bằng cách khác hoặc chơi khách nhé!',
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code: 'AUTH_INVALID',
        message:
          'Thông tin đăng nhập chưa đúng. Bạn kiểm tra lại hoặc bấm "Quên mật khẩu?" để lấy lại nhé.',
      };
    case 'auth/email-already-in-use':
    case 'auth/credential-already-in-use':
      return {
        code: 'AUTH_EXISTS',
        message:
          'Tài khoản này đã được đăng ký trước đó. Hãy chuyển sang mục Đăng nhập để tiếp tục nhé.',
      };
    case 'auth/weak-password':
      return {
        code: 'AUTH_WEAK_PW',
        message: 'Mật khẩu cần ít nhất 6 ký tự. Bạn hãy chọn mật khẩu dài và dễ nhớ hơn nhé.',
      };
    case 'auth/invalid-email':
      return {
        code: 'AUTH_BAD_EMAIL',
        message: 'Địa chỉ email chưa đúng định dạng (ví dụ: tenban@email.com).',
      };
    case 'auth/too-many-requests':
      return {
        code: 'AUTH_WAIT',
        message:
          'Bạn thử hơi nhiều lần liên tiếp nên hệ thống tạm nghỉ một chút. Hãy đợi vài phút rồi thử lại nhé.',
      };
    case 'auth/requires-recent-login':
      return {
        code: 'AUTH_RELOGIN',
        message:
          'Vì lý do an toàn, bạn hãy đăng xuất rồi đăng nhập lại trước khi đổi mật khẩu nhé.',
      };
    case 'auth/network-request-failed':
      return {
        code: 'AUTH_NETWORK',
        message: 'Kết nối mạng đang gián đoạn. Bạn kiểm tra Wi-Fi/4G rồi thử lại nhé.',
      };
    case 'auth/popup-closed-by-user':
      return {
        code: 'AUTH_CANCELLED',
        message: 'Bạn đã đóng cửa sổ đăng nhập Google trước khi hoàn tất.',
      };
    case 'auth/popup-blocked':
      return {
        code: 'AUTH_POPUP_BLOCKED',
        message:
          'Trình duyệt đang chặn cửa sổ đăng nhập Google. Bạn nhờ phụ huynh bật cửa sổ bật lên (pop-up) rồi thử lại nhé.',
      };
    case 'auth/unauthorized-domain':
      return {
        code: 'AUTH_DOMAIN',
        message:
          'Trang web này chưa được mở đăng nhập. Bạn có thể nhờ phụ huynh kiểm tra giúp hoặc chơi khách bình thường nhé!',
      };
    case 'auth/cancelled-popup-request':
      return {
        code: 'AUTH_POPUP_RETRY',
        message: 'Cửa sổ đăng nhập Google trước đó đã đóng. Bạn bấm lại nút Google để thử lần nữa nhé.',
      };
    case 'auth/operation-not-supported-in-this-environment':
    case 'auth/web-storage-unsupported':
      return {
        code: 'AUTH_BROWSER',
        message:
          'Trình duyệt hiện tại chưa hỗ trợ cửa sổ đăng nhập Google. Bạn thử mở bằng Chrome/Safari hoặc dùng Email & Mật khẩu nhé.',
      };
    case 'auth/account-exists-with-different-credential':
      return {
        code: 'AUTH_DIFF_METHOD',
        message:
          'Tài khoản này đã đăng ký bằng một cách khác (Google hoặc Email & Mật khẩu). Bạn hãy chọn đúng cách đã dùng trước đó nhé.',
      };
    case 'auth/internal-error':
      return {
        code: 'AUTH_INTERNAL',
        message:
          'Dịch vụ đăng nhập đang bận một chút. Bạn kiểm tra mạng rồi bấm thử lại sau nhé.',
      };
    case 'auth/user-disabled':
      return {
        code: 'AUTH_PAUSED',
        message: 'Tài khoản này đang tạm khóa. Bạn nhờ phụ huynh kiểm tra giúp nhé.',
      };
    case 'auth/provider-already-linked':
      return {
        code: 'AUTH_LINKED',
        message: 'Cách đăng nhập này đã được liên kết với hồ sơ của bạn rồi.',
      };
    default:
      return {
        code: code ? `AUTH_${code.replace(/^auth\//, '').toUpperCase().slice(0, 20)}` : 'AUTH_ERROR',
        message: 'Chưa thể hoàn tất thao tác tài khoản lúc này. Vui lòng thử lại sau nhé.',
      };
  }
}

/**
 * Ensures no email, UID, JSON blob, or raw stack ever reaches child-facing UI error text.
 */
export function sanitizeUserError(
  err: unknown,
  fallback = 'Chưa thể thực hiện lúc này. Bạn vui lòng thử lại sau nhé.'
): string {
  if (!err) return fallback;
  const raw =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  // Block JSON, emails, Firebase URLs, or long technical English stack strings
  if (
    trimmed.includes('{') ||
    trimmed.includes('}') ||
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(trimmed) ||
    /firebaseapp|googleapis|uid[:=]|token|Bearer /i.test(trimmed) ||
    trimmed.length > 180
  ) {
    return fallback;
  }
  // Never surface raw English Firestore permission errors to children
  if (/missing or insufficient permissions|insufficient permissions|permission[-_ ]denied/i.test(trimmed)) {
    const codeMatch = trimmed.match(/Mã hỗ trợ:\s*([a-zA-Z0-9/_-]+)/i);
    const supportCode = codeMatch ? codeMatch[1] : 'permission-denied';
    return `Chưa thể thực hiện lúc này vì quyền truy cập phòng đang tạm chặn. Bạn thử tải lại trang hoặc nhờ chủ phòng kiểm tra giúp nhé! (Mã hỗ trợ: ${supportCode})`;
  }
  // If it's a raw Firebase error code, map it warmly
  if (/^auth\/[a-z0-9-]+$/i.test(trimmed)) {
    return mapAuthErrorVi({ code: trimmed }).message;
  }
  return trimmed;
}

export interface UpgradeConflictNotice {
  providerLabel: string;
  keptCoins: number;
  keptLevel: number;
  keptItemsCount: number;
  guestCoins: number;
  guestLevel: number;
  guestItemsCount: number;
}
