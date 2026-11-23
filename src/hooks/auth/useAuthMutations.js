// src/hooks/auth/useAuthMutations.js
// Toàn bộ thao tác ghi của luồng xác thực (đăng nhập / đăng ký / OTP / quên & đặt lại mật khẩu).
// Cùng quy ước với useHomeQueries: mỗi thao tác là một hook độc lập, có mutationKey riêng,
// component chỉ lo UI (đọc isPending, truyền onSuccess/onError theo từng lần gọi).
//
// - meta.silent: component tự hiển thị lỗi cho người dùng → MutationCache toàn cục không log trùng.
// - Không retry (mặc định mutations.retry = false trong queryClient): tránh gửi OTP / đăng ký 2 lần.
// - saveSession nằm ở onSuccess của hook: ghi hồ sơ → subscribeStoredUser (queryClient.js) tự
//   reset cache cá nhân khi đổi tài khoản, không cần invalidate thủ công ở đây.
import { useMutation } from "@tanstack/react-query";
import authService from "../../services/authService";

export const AUTH_MUTATION_KEYS = {
  login: ["auth", "login"],
  register: ["auth", "register"],
  verifyLoginOtp: ["auth", "verify-login-otp"],
  verifyRegisterOtp: ["auth", "verify-register-otp"],
  resendOtp: ["auth", "resend-otp"],
  forgotPassword: ["auth", "forgot-password"],
  resetPassword: ["auth", "reset-password"],
};

const META = { silent: true };

/** Đăng nhập. Nếu BE yêu cầu OTP (requiresOtp) thì CHƯA lưu phiên. */
export const useLogin = () =>
  useMutation({
    mutationKey: AUTH_MUTATION_KEYS.login,
    mutationFn: ({ email, password }) => authService.login({ email, password }),
    onSuccess: (data) => {
      if (!data?.requiresOtp) authService.saveSession(data);
    },
    meta: META,
  });

export const useRegister = () =>
  useMutation({
    mutationKey: AUTH_MUTATION_KEYS.register,
    mutationFn: (payload) => authService.register(payload),
    meta: META,
  });

/** Xác thực OTP 2 bước khi đăng nhập → lưu phiên. */
export const useVerifyLoginOtp = () =>
  useMutation({
    mutationKey: AUTH_MUTATION_KEYS.verifyLoginOtp,
    mutationFn: ({ userId, code }) => authService.verifyOtp({ userId, code }),
    onSuccess: (data) => authService.saveSession(data),
    meta: META,
  });

export const useVerifyRegisterOtp = () =>
  useMutation({
    mutationKey: AUTH_MUTATION_KEYS.verifyRegisterOtp,
    mutationFn: ({ email, code }) => authService.verifyRegisterOtp({ email, code }),
    meta: META,
  });

export const useResendOtp = () =>
  useMutation({
    mutationKey: AUTH_MUTATION_KEYS.resendOtp,
    mutationFn: (userId) => authService.sendOtp(userId),
    meta: META,
  });

export const useForgotPassword = () =>
  useMutation({
    mutationKey: AUTH_MUTATION_KEYS.forgotPassword,
    mutationFn: (email) => authService.forgotPassword(email),
    meta: META,
  });

export const useResetPassword = () =>
  useMutation({
    mutationKey: AUTH_MUTATION_KEYS.resetPassword,
    mutationFn: (payload) => authService.resetPassword(payload),
    meta: META,
  });