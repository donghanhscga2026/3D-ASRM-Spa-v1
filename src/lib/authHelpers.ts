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
        code,
        message:
          'Đăng nhập bằng Email / Mật khẩu hiện chưa được bật trong Firebase Console (vào Authentication → Sign-in method → bật Email/Password). Bạn vẫn có thể đăng nhập bằng Google hoặc chơi khách ngay lúc này.',
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code,
        message:
          'Email hoặc mật khẩu chưa đúng. Bạn kiểm tra lại hoặc bấm "Quên mật khẩu?" để lấy lại nhé.',
      };
    case 'auth/email-already-in-use':
    case 'auth/credential-already-in-use':
      return {
        code,
        message:
          'Email hoặc tài khoản Google này đã được sử dụng trước đó. Hãy chuyển sang tab Đăng nhập để tiếp tục nhé.',
      };
    case 'auth/weak-password':
      return {
        code,
        message: 'Mật khẩu cần ít nhất 6 ký tự. Bạn hãy chọn mật khẩu dài và dễ nhớ hơn nhé.',
      };
    case 'auth/invalid-email':
      return {
        code,
        message: 'Địa chỉ email chưa đúng định dạng (ví dụ: tenban@email.com).',
      };
    case 'auth/too-many-requests':
      return {
        code,
        message:
          'Bạn thử hơi nhiều lần liên tiếp nên hệ thống tạm nghỉ một chút. Hãy đợi vài phút rồi thử lại nhé.',
      };
    case 'auth/requires-recent-login':
      return {
        code,
        message:
          'Vì lý do an toàn, bạn hãy đăng xuất rồi đăng nhập lại trước khi đổi mật khẩu nhé.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Kết nối mạng đang gián đoạn. Bạn kiểm tra Wi-Fi/4G rồi thử lại nhé.',
      };
    case 'auth/popup-closed-by-user':
      return {
        code,
        message: 'Bạn đã đóng cửa sổ đăng nhập Google trước khi hoàn tất.',
      };
    case 'auth/popup-blocked':
      return {
        code,
        message:
          'Trình duyệt đang chặn cửa sổ đăng nhập Google. Bạn hãy cho phép mở cửa sổ bật lên (pop-up) rồi thử lại nhé.',
      };
    case 'auth/unauthorized-domain': {
      const host =
        typeof window !== 'undefined' && window.location?.hostname
          ? window.location.hostname
          : 'tên miền hiện tại';
      return {
        code,
        message: `Tên miền "${host}" chưa được cấp phép đăng nhập trong Firebase Console (vào Authentication → Settings → Authorized domains và thêm "${host}"). Trong lúc chờ, bạn vẫn có thể chơi khách bình thường nhé.`,
      };
    }
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: 'Cửa sổ đăng nhập Google trước đó đã bị hủy. Bạn bấm lại nút Google để thử lần nữa nhé.',
      };
    case 'auth/operation-not-supported-in-this-environment':
    case 'auth/web-storage-unsupported':
      return {
        code,
        message:
          'Trình duyệt hiện tại (hoặc chế độ ẩn danh/nhúng) không hỗ trợ cửa sổ đăng nhập Google. Bạn thử mở bằng Chrome/Safari hoặc dùng Email & Mật khẩu nhé.',
      };
    case 'auth/account-exists-with-different-credential':
      return {
        code,
        message:
          'Email này đã đăng ký bằng một phương thức khác (Google hoặc Email & Mật khẩu). Bạn hãy đăng nhập bằng cách đã dùng trước đó nhé.',
      };
    case 'auth/internal-error':
      return {
        code,
        message:
          'Dịch vụ đăng nhập đang phản hồi lỗi nội bộ. Bạn vui lòng kiểm tra mạng, thử tắt trình chặn quảng cáo rồi bấm thử lại nhé.',
      };
    case 'auth/user-disabled':
      return {
        code,
        message: 'Tài khoản này đang tạm khóa. Bạn nhờ phụ huynh hoặc quản trị viên kiểm tra giúp nhé.',
      };
    case 'auth/provider-already-linked':
      return {
        code,
        message: 'Phương thức đăng nhập này đã được liên kết với hồ sơ của bạn rồi.',
      };
    default:
      return {
        code,
        message: 'Chưa thể hoàn tất thao tác tài khoản lúc này. Vui lòng thử lại sau nhé.',
      };
  }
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
