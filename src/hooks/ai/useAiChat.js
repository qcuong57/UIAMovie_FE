// src/hooks/ai/useAiChat.js
import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import aiService from "../../services/aiService";
import { queryKeys } from "../../config/queryKeys";
import { GREETING } from "../../components/ai/config/aiChatConfig";

// Hằng số cấp module → tham chiếu ổn định, không tạo mảng mới mỗi render
export const AI_INITIAL_MESSAGES = [{ role: "assistant", content: GREETING }];

const withoutTyping = (list) => list.filter((m) => !m._typing);

export const getAiErrorMessage = (err, msgLimit) => {
  const status = err?.response?.status;
  if (status === 503) return "Dịch vụ AI đang quá tải hoặc tạm gián đoạn. Vui lòng thử lại sau ít phút.";
  if (status === 429) return "Bạn gửi hơi nhanh, vui lòng chờ một chút rồi thử lại.";
  if (status === 400) return `Tin nhắn không hợp lệ (tối đa ${msgLimit} ký tự). Hãy rút gọn câu hỏi rồi thử lại.`;
  return "Xin lỗi, không thể kết nối tới AI. Vui lòng thử lại sau.";
};

/** Lịch sử hội thoại: nằm trong cache, không có nguồn server → staleTime/gcTime vô hạn. */
export function useAiChatMessages() {
  return useQuery({
    queryKey: queryKeys.aiChat.messages,
    queryFn: () => AI_INITIAL_MESSAGES,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnMount: false,
    meta: { silent: true },
  });
}

/** Gửi tin: onMutate thêm tin người dùng + bong bóng "đang gõ", onSuccess/onError thay thế bong bóng đó. */
export function useSendAiMessage() {
  const qc = useQueryClient();
  const setMessages = (updater) =>
    qc.setQueryData(queryKeys.aiChat.messages, (prev = AI_INITIAL_MESSAGES) => updater(prev));

  return useMutation({
    mutationKey: queryKeys.aiChat.send,
    mutationFn: ({ message, history, clientContext }) =>
      aiService.chat(message, history, clientContext),

    onMutate: async ({ message }) => {
      await qc.cancelQueries({ queryKey: queryKeys.aiChat.messages });
      setMessages((prev) => [
        ...prev,
        { role: "user", content: message },
        { role: "assistant", content: "", _typing: true },
      ]);
    },

    onSuccess: ({ reply, movies, tvshows, intent, compareTable, suggestedActions }) => {
      setMessages((prev) => [
        ...withoutTyping(prev),
        {
          role: "assistant",
          content: reply,
          movies: movies?.length ? movies : undefined,
          tvshows: tvshows?.length ? tvshows : undefined,
          intent: intent ?? "movie",
          compareTable: compareTable ?? null,
          suggestedActions: suggestedActions ?? [],
        },
      ]);
    },

    onError: (err, { msgLimit }) => {
      setMessages((prev) => [
        ...withoutTyping(prev),
        { role: "assistant", content: getAiErrorMessage(err, msgLimit), _error: true },
      ]);
    },
  });
}

/** "Trò chuyện mới" */
export function useClearAiChat() {
  const qc = useQueryClient();
  return useCallback(
    () => qc.setQueryData(queryKeys.aiChat.messages, AI_INITIAL_MESSAGES),
    [qc],
  );
}