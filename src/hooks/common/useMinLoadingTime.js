// src/hooks/common/useMinLoadingTime.js
// Giữ loading screen đủ lâu để intro (UIA → MOVIE) diễn hết trước khi mở trang.
//
// Vẫn dựa vào data thật: trả về `true` khi data CHƯA xong, HOẶC khi intro chưa
// đủ `minMs`. Data về chậm hơn minMs thì không làm trang chờ thêm.
// Chỉ áp dụng cho lần mount đầu của component dùng hook (mở trang); các lần
// `loading` bật lại sau đó đi theo data như bình thường.
//
// 2500ms ≈ UIA mask-reveal (~1s) + MOVIE đẩy vào (1.0s delay + 0.95s)
//          + ~0.5s giữ nguyên logo cho người dùng kịp nhìn.
// Nếu đổi MOVIE_DELAY / T_MOVIE trong LoadingScreen.jsx thì chỉnh số này theo.

import { useEffect, useState } from "react";

export const useMinLoadingTime = (loading, minMs = 2500) => {
  const [elapsed, setElapsed] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setElapsed(true), minMs);
    return () => clearTimeout(id);
  }, [minMs]);

  return loading || !elapsed;
};