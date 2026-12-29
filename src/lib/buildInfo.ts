/**
 * Visible build version used to confirm all players in a match run the exact same client code.
 */
export const BUILD_VERSION = 'B5.5.4-2026.12.29';
export const BUILD_LABEL = `Bản dựng: ${BUILD_VERSION}`;

export interface BuildChangelogEntry {
  version: string;
  date: string;
  title: string;
  items: string[];
}

export const BUILD_CHANGELOG: BuildChangelogEntry[] = [
  {
    version: 'B5.5.4-2026.12.29', date: '29/12/2026',
    title: 'LINH trẻ đúng tuổi, chấm thu vào vùng da mặt',
    items: ['Tạo lại LINH Người thật/Pixar trẻ, mặt thẳng; thu chấm chuẩn vào trong khuôn mặt tránh tóc/cổ/tai; mô tả phong cách Người thật rõ là ảnh tả thực hư cấu.'],
  },
  {
    version: 'B5.5.3-2026.12.29', date: '29/12/2026',
    title: 'Người thật đủ 10 nhân vật, Pixar phân biệt mặt rõ',
    items: ['Tạo ảnh người thật riêng cho 9 nhân vật còn lại và ảnh Pixar mặt phân biệt cho cả 10 nhân vật, giữ chuẩn một góc thẳng đứng và bộ chấm chung.'],
  },
  {
    version: 'B5.5.2-2026.12.29', date: '29/12/2026',
    title: 'Hạ chấm trán/má xuống da, tránh tóc mái Anime',
    items: ['Chấm trán và má trên trong bộ chấm chuẩn hạ nhẹ xuống vùng da để không nằm trên tóc mái phong cách Anime.'],
  },
  {
    version: 'B5.5.1-2026.12.29', date: '29/12/2026',
    title: 'Chuẩn hóa vị trí/tỷ lệ mặt 10 nhân vật × 3 phong cách, đổi nhân vật trong spa',
    items: ['Cắt khung chuẩn cho cả 30 ảnh thẳng đứng để mặt cùng vị trí/tỷ lệ, chấm dùng chung khớp mọi nhân vật/phong cách; đổi nhân vật ngay trong spa đơn, chỉ khóa khi vào trận chính thức.'],
  },
  {
    version: 'B5.5.0-2026.12.29', date: '29/12/2026',
    title: 'Một góc thẳng đứng chuẩn cho cả 10 nhân vật',
    items: ['Bỏ góc nghiêng: mọi nhân vật, mọi phong cách dùng một góc thẳng đứng thấy đầy đủ khuôn mặt, một vị trí mặt chuẩn và một bộ chấm dùng chung nên chấm không còn lệch theo góc/nhân vật.'],
  },
  {
    version: 'B5.4.28-2026.12.29', date: '29/12/2026',
    title: 'Chấm LINH Pixar góc nghiêng về đúng mặt',
    items: ['Tọa độ chấm riêng cho LINH Pixar góc nghiêng vì mặt trong ảnh nằm lệch phải/trên so với Anime.'],
  },
  {
    version: 'B5.4.27-2026.12.29', date: '29/12/2026',
    title: 'Chấm mụn góc nghiêng Anime/Pixar bám đúng mặt MAI/LINH',
    items: ['Thêm tọa độ chấm riêng cho góc nghiêng Anime/Pixar của MAI và LINH, không còn dùng tọa độ góc thẳng rơi xuống chăn/khay.'],
  },
  {
    version: 'B5.4.26-2026.12.29', date: '29/12/2026',
    title: 'LINH góc nghiêng Anime/Pixar riêng',
    items: ['LINH góc nghiêng Anime và Pixar có cảnh nghiêng riêng; thu chấm thấp nhất góc nghiêng Người thật về vùng hàm.'],
  },
  {
    version: 'B5.4.25-2026.12.29', date: '29/12/2026',
    title: 'LINH Người thật riêng, MAI góc nghiêng Anime/Pixar riêng',
    items: ['LINH phong cách Người thật nay là ảnh người thật riêng cả hai góc, không trùng Anime; MAI góc nghiêng Anime/Pixar có cảnh nghiêng riêng thay vì dùng chung ảnh thẳng.'],
  },
  {
    version: 'B5.4.24-2026.12.29', date: '29/12/2026',
    title: 'Tiến độ tổng chơi đơn khớp 4 bước chăm sóc',
    items: ['Phần trăm tổng là trung bình của 4 bước, không còn cảnh 4 bước 100% mà tổng mới 80% phải vuốt thêm.'],
  },
  {
    version: 'B5.4.23-2026.12.29', date: '29/12/2026',
    title: 'Trang chủ desktop vừa một màn hình, không thanh cuộn',
    items: ['Khung game desktop rộng và cao hơn, trang chủ gọn lại để xem trọn nội dung chính mà không cần cuộn.'],
  },
  {
    version: 'B5.4.22-2026.12.29', date: '29/12/2026',
    title: 'Không cộng điểm vuốt sau 100% multiplayer',
    items: ['Sau khi đạt 100%, vuốt thêm không cộng điểm nữa để điểm trực tiếp khớp kết quả chốt và tránh farm.'],
  },
  {
    version: 'B5.4.21-2026.12.29', date: '29/12/2026',
    title: 'Bọt xốp nhẹ hơn, giữ điểm khi đang chốt',
    items: ['Bọt xốp multiplayer trong suốt hơn để không che mặt.', 'Khi đang chốt kết quả vẫn hiện điểm và phần trăm cuối thay vì dấu ba chấm.'],
  },
  {
    version: 'B5.4.20-2026.12.29', date: '29/12/2026',
    title: 'Ván multiplayer kết thúc sớm khi mọi người đạt 100%',
    items: ['Khi tất cả người chơi đạt 100%, ván chốt ngay thay vì chờ hết giờ, tránh farm điểm sau khi hoàn thành và giữ nhịp chơi gọn.'],
  },
  {
    version: 'B5.4.19-2026.12.29', date: '29/12/2026',
    title: 'Chống kẹt chốt kết quả và cân bằng điểm multiplayer',
    items: [
      'Mỗi lần gọi chốt kết quả có giới hạn 8 giây và tự thử lại, tránh kẹt Đang chốt khi một người mất kết nối.',
      'Combo chỉ còn là thưởng nhẹ thay vì nhân điểm gấp nhiều lần, điểm phản ánh tiến độ công bằng hơn.',
      'Đếm ngược hiện lớn giữa màn hình; bọt xốp trong suốt hơn, không che mặt.',
    ],
  },
  {
    version: 'B5.4.18-2026.12.29', date: '29/12/2026',
    title: 'Multiplayer công bằng hơn: đếm ngược và thưởng hoàn thành',
    items: [
      'Thêm 3 giây đếm ngược trước khi ván bắt đầu để mọi người vào ván cùng lúc.',
      'Đạt 100% được +350 điểm thưởng và vẫn vuốt thư giãn thêm được điểm nhỏ, không còn lợi thế khi cố tình không hoàn thành.',
      'Bảng vinh danh ghi rõ buổi Spa đơn để phân biệt với trận online.',
    ],
  },
  {
    version: 'B5.4.17-2026.12.29', date: '29/12/2026',
    title: 'Tách bundle để tải và cập nhật nhanh hơn',
    items: ['Tách React và Firebase thành chunk vendor riêng để trình duyệt cache lâu hơn; entry ứng dụng giảm từ khoảng 309 KB xuống khoảng 46 KB gzip.'],
  },
  {
    version: 'B5.4.16-2026.12.29', date: '29/12/2026',
    title: 'MAI và LINH có cảnh Spa lấp đầy khung',
    items: ['Nhân rộng chuẩn khung MINH ANH cho MAI và LINH: cảnh Người thật thẳng đứng/nghiêng riêng, Anime/Pixar dùng chuẩn khung lấp mép ở cả hai góc.'],
  },
  {
    version: 'B5.4.15-2026.12.29', date: '29/12/2026',
    title: 'Nhịp vuốt rõ bước, bảng vinh danh rõ buổi Spa, nhận thưởng chống bấm đúp',
    items: ['Một lượt vuốt liên tục chỉ tính cho một bước chăm sóc, nhấc tay mới sang bước tiếp theo. Bảng vinh danh hiện số buổi Spa và ghi rõ thắng/trận online. Nút nhận thưởng nhiệm vụ khóa lại và hiện Đang nhận… trong lúc đồng bộ.'],
  },
  {
    version: 'B5.4.14-2026.12.29', date: '29/12/2026',
    title: 'Góc Nghiêng được lưu đúng và lấp kín mép phải',
    items: ['Đổi góc ngay trong màn chơi nay lưu vào hồ sơ/đám mây và hiện đúng nhãn ở màn kết quả; chuẩn khung tính theo cạnh ảnh chiếu thật qua camera nên góc Nghiêng không còn dải hồng ở mép phải.'],
  },
  {
    version: 'B5.4.13-2026.12.29', date: '29/12/2026',
    title: 'MINH ANH lấp sát mép khung chơi ở cả 3 phong cách và 2 góc',
    items: ['Gom chuẩn khung cảnh dùng chung theo tỉ lệ khung chơi thật: ảnh cảnh phủ kín bốn mép, mặt phẳng ảnh hướng theo camera để hết cảm giác hình chữ nhật nghiêng, đồng bộ góc đã chọn ngay khi vào Spa và giữ đầu/tóc trong vùng an toàn.'],
  },
  {
    version: 'B5.4.12-2026.12.29', date: '29/12/2026',
    title: 'Chỉ 2 góc cận cảnh: thẳng đứng và nghiêng',
    items: ['Bỏ toàn cảnh/mặt trước/cận cảnh cũ; chỉ còn Cận cảnh thẳng đứng từ trên nhìn xuống mặt và Cận cảnh nghiêng, bối cảnh spa lấp trọn giao diện. MINH ANH có ảnh thẳng đứng riêng đủ 3 phong cách.'],
  },
  {
    version: 'B5.4.3-2026.12.29', date: '29/12/2026',
    title: 'Căn lại dấu chấm theo ảnh cảnh và xóa cảm giác khung tranh',
    items: ['Chồng tọa độ kiểm tra trực tiếp lên 3 ảnh MINH ANH để đưa chấm về trán/má/cánh mũi/cằm; phóng cảnh và làm mềm mép ảnh để toàn cảnh không còn panel chữ nhật nổi trên nền tối.'],
  },
  {
    version: 'B5.4.2-2026.12.29', date: '29/12/2026',
    title: 'Khôi phục phong cách Người thật từ bản đầu',
    items: ['Tra cứu GitHub bản đầu fc34f05, tạo lại MINH ANH Người thật giống ảnh thật nằm ngửa spa, tuổi trẻ 10–18, kín đáo; đổi nhãn đủ 3 phong cách Người thật/Anime Nhật/Pixar 3D.'],
  },
  {
    version: 'B5.4.1-2026.12.29', date: '29/12/2026',
    title: 'Ẩn cảnh 3D giả che ảnh nằm spa & căn khung mặt',
    items: ['Ẩn giường/chăn/gối 3D cũ khi dùng ảnh cảnh spa trọn vẹn, đưa mặt về tâm camera và giảm phóng để không cắt trán/cận cảnh.'],
  },
  {
    version: 'B5.4.0-2026.12.29', date: '29/12/2026',
    title: 'MINH ANH nằm ngửa spa theo góc chăm sóc thật',
    items: [
      'Tạo lại MINH ANH đủ 3 phong cách theo góc cao chéo từ phía chân giường: đầu trên gối, vai áo choàng, thân dưới chăn kéo về tiền cảnh.',
      'Bỏ cảnh chăn/nệm 3D giả cho MINH ANH, dùng trọn ảnh giường spa và căn lại dấu chấm theo mặt trong ảnh mới.',
    ],
  },
  {
    version: 'B5.3.9-2026.12.29',
    date: '29/12/2026',
    title: 'Giường/chăn có dáng người nằm thật & cắt mảnh trắng Anime',
    items: [
      'Nệm bo tròn thấp, chăn hồng nổi khối kéo về phía người chơi để thấy dáng người nằm dưới chăn thay vì mặt bàn trắng phẳng.',
      'Thu hẹp mặt nạ vai dưới hàm để cắt hai mảnh trắng nhọn trong ảnh Anime, giữ đầu/tóc/vai trên gối.',
      'Đưa chấm trán phải Anime vào vùng da trán, giữ chấm mũi/cằm đúng vị trí.',
    ],
  },
  {
    version: 'B5.3.8-2026.12.29',
    date: '29/12/2026',
    title: 'Chăn spa mềm có dáng người nằm & dấu chấm đúng mũi',
    items: [
      'Thay khối chăn trắng vuông bằng chăn bo tròn thấp, thấy vai/áo choàng và dáng nằm dưới chăn, không che miệng/cằm.',
      'Đưa chấm cánh mũi Tả thực/Pixar lên đúng mũi, hạ chấm trán Anime xuống da trán và giữ chấm cằm trên mặt.',
      'Bỏ hai gối ôm nhọn hai bên gây mảnh trắng lạ cạnh tóc/cổ.',
    ],
  },
  {
    version: 'B5.3.7-2026.12.29',
    date: '29/12/2026',
    title: 'Chơi đơn nằm giường spa thật, dấu chấm đúng mặt & bỏ khung tranh',
    items: [
      'Dựng lại cảnh chơi đơn theo góc nhìn từ trên xuống: đầu ngả trên gối, giường và chăn kéo về phía người chơi, không còn cảm giác tranh chân dung đóng khung dựng đứng.',
      'Mặt nạ alpha hữu cơ chỉ giữ đầu, tóc và vai trên gối; nền chủ đề, thân đứng và vật cầm tay không còn lộ trong cảnh chăm sóc.',
      'Căn lại dấu chấm mặc định Anime/Pixar và Minh Anh tả thực vào trán, má, cánh mũi, cằm; không còn chấm rơi xuống tóc, cổ hoặc miệng.',
      'Giữ nguyên kinh tế, thưởng và chơi mạng; chưa mở test nhóm cho tới khi trải nghiệm chơi đơn được duyệt.',
    ],
  },
  {
    version: 'B5.3.6-2026.12.28',
    date: '28/12/2026',
    title: 'Bối cảnh giường spa thật, xóa nét cung trên mặt & đồng bộ nhân vật',
    items: [
      'Gỡ hoàn toàn khung tranh gỗ và viền hộp — cả chơi đơn 3D, giường chơi mạng, sảnh chờ và thẻ Trước / Sau đều là cảnh nhân vật nằm thư giãn trên giường spa có gối, chăn, đầu giường, rèm và bàn dụng cụ.',
      'Xóa sạch các nét cung tròn thừa trên mắt/miệng và vòng tròn cắt ngang mặt ở cả 3 phong cách (Minh họa tả thực hư cấu, Anime 2D, 3D Pixar).',
      'Căn lại đúng vị trí từng chấm mụn theo từng nhân vật, phong cách và góc nhìn — đổi góc cận cảnh/trái/phải chấm mụn vẫn bám khít trên da.',
      'Cập nhật đồng thời nhân vật, phong cách và góc nhìn từ một nguồn duy nhất để thanh trên, màn vào phòng, sảnh chờ và bảng hạng không bị nhảy hay lệch kiểu.',
    ],
  },
  {
    version: 'B5.3.5-2026.12.28',
    date: '28/12/2026',
    title: 'Luôn gửi điểm mới nhất khi chốt, gọn màn vào phòng & 2 cột vừa khít',
    items: [
      'Gửi điểm mới nhất (kèm số thứ tự flushSeq) ngay cả khi tiến độ đã đạt 100% mà bạn vẫn bấm nốt hoặc dùng hỗ trợ tăng điểm/thử thách.',
      'Tự gửi bù khi chuyển tab, ẩn trang, nhịp heartbeat và chờ gửi xong trước khi chốt kết quả — không ghi đè điểm mới bằng gói cũ đến trễ.',
      'Thu gọn 2 cột bên trên máy tính (1366×768 & 1024×600): hiển thị trọn vẹn trong một màn hình, không cuộn trong cột và không cắt chữ bằng dấu ….',
      'Đưa nút Tạo phòng và Vào phòng lên ngay trên màn hình đầu (desktop và điện thoại dọc) không cần cuộn, giữ thanh công cụ điện thoại dọc gọn 34dvh không cuộn.',
    ],
  },
  {
    version: 'B5.3.4-2026.12.28',
    date: '28/12/2026',
    title: 'Khóa kết quả một nguồn, chờ gửi điểm cuối, khóa thao tác hết giờ & gọn giao diện',
    items: [
      'Sau khi chốt kết quả, bảng xếp hạng chỉ đọc trực tiếp từ finalResults.rankedMembers đã khóa — không bao giờ dùng số tạm trực tiếp để tránh lệch điểm.',
      'Chờ hoàn tất việc gửi điểm, tiến độ và thử thách của chính bạn (ensureOwnFlushed) trước khi đọc trạng thái chốt kết quả.',
      'Khóa ngay thao tác chạm/quét, bấm nốt, dùng thẻ hỗ trợ và cập nhật tiến độ ngay khi đến giờ kết thúc (endsAt) hoặc đã có kết quả chung.',
      'Thu gọn 2 cột bên trên máy tính, cố định thanh công cụ 34dvh không tràn trên điện thoại dọc (xếp tab/lưới) và tối ưu hộp kết quả vừa gọn một màn hình.',
    ],
  },
  {
    version: 'B5.3.3-2026.12.28',
    date: '28/12/2026',
    title: 'Giữ dữ liệu khi vào lại trận, đồng bộ ảnh nhân vật & lọc sạch bảng vinh danh',
    items: [
      'Không còn xóa hồ sơ người chơi khỏi trận khi tab bị đóng giữa chừng — vào lại sẽ giữ nguyên điểm, tiến độ, thử thách (kể cả Dưỡng ẩm dịu nhẹ), biệt danh và phong cách nhân vật.',
      'Bảng trực tiếp luôn giữ đủ mọi người trong danh sách participantIds (hiển thị "Mất kết nối" thay vì biến mất hay hiện giường trống), đồng thời tự tạo lại bản ghi nếu thiếu để không rơi nhịp đồng bộ.',
      'Giữ chặt biệt danh an toàn bạn tự chọn trong phòng chơi (không tự đổi về tên tài khoản khi vào lại hay tải lại trang).',
      'Tất cả khu vực công khai (thanh trên, sảnh chờ, giường chơi, bảng hạng, kết quả, chợ, bảng vinh danh) dùng ảnh nhân vật minh họa bạn đã chọn — không hiện ảnh Google hay vòng tròn chữ cái.',
      'Bảng vinh danh tự ẩn mọi dòng 0 điểm/0 trận (kể cả hồ sơ cũ có nhãn chính thức) và chặn tuyệt đối ảnh Google cũ ngay khi đọc dữ liệu.',
    ],
  },
  {
    version: 'B5.3.2-2026.12.28',
    date: '28/12/2026',
    title: 'Sửa lỗi quyền vào phòng chơi cùng bạn & báo lỗi dễ hiểu',
    items: [
      'Khắc phục lỗi người chơi không phải chủ phòng bị chặn khi bấm Vào phòng: cập nhật luật Firestore cho phép người chơi đã đăng nhập tự thêm/gỡ đúng mã mình trong danh sách memberIds khi phòng đang ở sảnh chờ (tối đa 4 bạn, không đổi được chủ phòng hay trạng thái trận).',
      'Đồng bộ trường updatedAt khi rời sảnh chờ để khớp đúng luật kiểm tra an toàn.',
      'Chuyển lỗi quyền truy cập tiếng Anh sang lời nhắc tiếng Việt thân thiện kèm mã hỗ trợ (không hiện câu kỹ thuật "Missing or insufficient permissions.").',
    ],
  },
  {
    version: 'B5.3.1-2026.12.28',
    date: '28/12/2026',
    title: 'Gọn khung điện thoại, biệt danh an toàn & thông tin minh họa rõ ràng',
    items: [
      'Gỡ hoàn toàn thanh trượt ngang trong bảng dụng cụ, bước chăm sóc, kỹ năng hỗ trợ và câu cổ vũ trên điện thoại — xếp gọn thành lưới vừa tầm tay ở 1/3 dưới màn hình.',
      'Rà soát toàn bộ lời mô tả nhân vật cho trung thực đúng với cách trò chơi hoạt động (không ghi sai hiệu ứng cộng điểm/phạm vi online).',
      'Không lấy tên thật hoặc email từ tài khoản Google đưa ra bảng xếp hạng, phòng chơi hay chợ Coin — chỉ dùng biệt danh an toàn do bạn tự đặt.',
      'Thêm khung độ tuổi nhân vật hư cấu và danh sách kiểm tra an toàn cho cả 10 nhân vật (áp dụng chung cho cả 3 phong cách vẽ).',
      'Gỡ kiểm tra kết nối tự động khi mở trang, dọn thư viện thừa và thêm kiểm tra dung lượng bản dựng + kiểm thử tự động.',
    ],
  },
  {
    version: 'B5.3-2026.12.28',
    date: '28/12/2026',
    title: 'Sửa xong đăng nhập Google & đồng bộ hồ sơ đám mây',
    items: [
      'Khắc phục lỗi đăng nhập Google (auth/permission-denied-on-the-service) bằng cách hoàn thiện giới hạn địa chỉ web hợp lệ (HTTP-referrer) cho khóa Firebase Browser API: gồm tên miền trò chơi, tên miền AI Studio & bản xem trước, và tên miền xử lý đăng nhập Firebase.',
      'Vẫn giữ chặt giới hạn quyền API chỉ dùng cho Cloud Firestore, Firebase Installations, Identity Toolkit và Token Service để bảo vệ an toàn tài khoản.',
      'Đã kiểm tra đăng xuất / đăng nhập lại bằng Google và tải đúng hồ sơ lưu trên đám mây trực tiếp trên trang web đang chạy.',
    ],
  },
  {
    version: 'B5.2-2026.12.28',
    date: '28/12/2026',
    title: 'Rà soát toàn diện & giao diện gọn đẹp hơn',
    items: [
      'Màn hình vào phòng chơi cùng bạn mở rộng 2 cột trên máy tính — hết bị cắt đầu biểu tượng tím và không cần cuộn dọc dài.',
      'Gỡ thanh cuộn ngang còn sót ở thanh công cụ chơi đơn và thanh chọn màn hình trên điện thoại.',
      'Thêm cơ chế tự dừng chờ sau 25 giây nếu có bạn rớt mạng hẳn trước khi chốt điểm (tuyệt đối không tự bịa điểm hay cộng Coin sai).',
      'Khóa mã giao dịch chợ Coin chống ghi trùng khi mở nhiều tab cùng lúc; dọn mã BOT cũ và ảnh thừa không dùng.',
      'Thêm Nhật ký cập nhật ngay trong mục Hướng dẫn và Hồ sơ.',
    ],
  },
  {
    version: 'B5.1-2026.12.28',
    date: '28/12/2026',
    title: 'Khôi phục 3 phong cách nhân vật & chọn ngẫu nhiên',
    items: [
      'Đủ 3 phong cách minh họa hư cấu an toàn: Minh họa tả thực, Hoạt hình 2D Nhật, Hoạt hình 3D Pixar.',
      'Thêm 4 góc nhìn (Chính diện, Nghiêng trái, Nghiêng phải, Cận cảnh) và nút Chọn ngẫu nhiên khác bạn bè.',
      'Đồng bộ phong cách, nhân vật và góc nhìn của từng người trên sảnh chờ, giường chơi, bảng hạng, kết quả và thẻ Trước / Sau.',
    ],
  },
  {
    version: 'B5-2026.12.28',
    date: '28/12/2026',
    title: 'Kết quả chung 1 nguồn, chặn vào trễ & sẵn sàng chuẩn',
    items: [
      'Mọi thiết bị đọc chung một bảng kết quả đã chốt trên máy chủ (một công thức thưởng duy nhất).',
      'Chặn vào giữa chừng sau khi trận đã bắt đầu và kiểm tra nút Sẵn sàng thật trên máy chủ trước khi mở trận.',
      'Thêm mã phiên bản hiển thị và cảnh báo tải lại khi lệch bản dựng giữa các máy trong phòng.',
    ],
  },
];

export function hasBuildMismatch(remoteVersion?: string | null): boolean {
  if (typeof remoteVersion !== 'string') return false;
  const clean = remoteVersion.trim();
  return clean.length > 0 && clean !== BUILD_VERSION;
}

const LAST_BUILD_KEY = 'asmr_spa_last_seen_build';

/**
 * Remembers the newest build version string seen in localStorage so stale tabs can prompt reload.
 * Limitation: detects mismatches against room/member buildVersion or a previously seen newer build
 * on the same browser; cannot detect a brand-new remote deployment while offline on Home.
 */
export function recordBuildVersionSeen(version: string = BUILD_VERSION): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LAST_BUILD_KEY, version);
    }
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export function getStoredBuildVersion(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LAST_BUILD_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}
