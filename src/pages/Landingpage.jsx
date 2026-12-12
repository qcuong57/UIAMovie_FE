// src/pages/LandingPage.jsx
// Auth experience — built on the existing UIAMovie design system:
//  • tokens      : context/homeTokens.js   (C, FONT_*, GOOGLE_FONTS)
//  • motion      : motion-configs/motionConfig.js, variants.js, transitions.js
//  • a11y        : MotionConfig reducedMotion="user" + useReducedMotion
// No new dependencies, no new contexts. Auth logic/hooks are unchanged.
import React, { useState, useEffect, useCallback } from "react";
import {
  motion,
  AnimatePresence,
  MotionConfig,
  useReducedMotion,
} from "framer-motion";
import {
  Play,
  Film,
  Shield,
  Zap,
  Star,
  Check,
  ArrowLeft,
  Eye,
  EyeOff,
  AlertCircle,
  Ban,
} from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { getApiErrorMessage } from "../utils/apiError";
import { validateUsername } from "../utils/validators";
import { useIsMobile } from "../hooks/common/useIsMobile";
import { useStoredUser } from "../hooks/user/useStoredUser";
import {
  useLogin,
  useRegister,
  useVerifyLoginOtp,
  useVerifyRegisterOtp,
  useResendOtp,
  useForgotPassword,
  useResetPassword,
} from "../hooks/auth/useAuthMutations";
import { postLoginPath, safeReturnPath } from "../utils/authRedirect";
import PosterWall from "../components/common/PosterWall";
import { LANDING_POSTERS } from "../config/posterAssets";

// ── Design system reuse ──────────────────────────────────────────────────────
import {
  C as TOKENS,
  FONT_DISPLAY,
  FONT_BODY,
  GOOGLE_FONTS,
} from "../context/homeTokens";
import { MOTION } from "../motion-configs/motionConfig";
import {
  slideUpVariants,
  textLinesContainerVariants,
  textLineVariants,
  chipRowVariants,
  chipVariants,
  spinnerVariants,
  fadeInVariants,
} from "../motion-configs/variants";
import { TRANSITION_FAST } from "../motion-configs/transitions";

// Local aliases onto the shared tokens (page-only extras: input bg, orange for ban).
const C = {
  bg: TOKENS.bg,
  card: TOKENS.surfaceMid,
  input: "#0a0a0a",
  border: TOKENS.border,
  borderF: TOKENS.borderAccent,
  borderE: "rgba(229,24,30,0.65)",
  accent: TOKENS.accent,
  accentL: TOKENS.accentSoft,
  text: TOKENS.text,
  sub: TOKENS.textSub,
  dim: TOKENS.textDim,
  green: TOKENS.green,
  orange: "#f97316",
};

// Shared timing: 180–350ms for UI, existing expo-out for entrances.
const T_UI = { duration: MOTION.duration.instant + 0.05, ease: "easeOut" }; // 0.2s
const T_ENTER = { duration: MOTION.duration.slow, ease: MOTION.ease.cinematic };

const extractErrorMessage = (e, defaultMsg = "Đã có lỗi xảy ra") => {
  if (e.response?.status === 429) {
    return "Bạn thao tác quá nhanh hoặc nhập sai nhiều lần. Vui lòng đợi 1 phút trước khi thử lại.";
  }
  return getApiErrorMessage(e, defaultMsg);
};

// ─── Shared style fragments ─────────────────────────────────────────────────
const backBtnStyle = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  background: "none",
  border: "none",
  cursor: "pointer",
  color: C.sub,
  padding: "0 0 20px",
  fontFamily: FONT_BODY,
  fontSize: 13,
};
const linkBtnStyle = {
  background: "none",
  border: "none",
  cursor: "pointer",
  fontFamily: FONT_BODY,
  fontSize: 12,
  color: C.sub,
  textDecoration: "underline",
  textDecorationColor: C.dim,
  padding: 0,
};
const ghostBtnStyle = {
  width: "100%",
  padding: "13px",
  borderRadius: 12,
  cursor: "pointer",
  background: "rgba(255,255,255,0.03)",
  border: `1px solid ${C.border}`,
  color: C.sub,
  fontFamily: FONT_DISPLAY,
  fontSize: 13,
  fontWeight: 600,
  transition: "border-color 0.2s ease, color 0.2s ease",
};
const titleStyle = { fontSize: 20, fontWeight: 800, color: C.text, marginBottom: 4 };
const subStyle = { fontFamily: FONT_BODY, fontSize: 13, color: C.sub, lineHeight: 1.65 };

const hoverIn = (e) => {
  e.currentTarget.style.borderColor = "rgba(255,255,255,0.18)";
  e.currentTarget.style.color = C.text;
};
const hoverOut = (e) => {
  e.currentTarget.style.borderColor = C.border;
  e.currentTarget.style.color = C.sub;
};

// ─── Banned account banner ───────────────────────────────────────────────────
function BannedMsg({ reason }) {
  return (
    <motion.div
      variants={slideUpVariants}
      initial="hidden"
      animate="visible"
      transition={T_UI}
      style={{
        padding: "14px 16px",
        borderRadius: 8,
        marginBottom: 14,
        background: "rgba(249,115,22,0.08)",
        border: "1px solid rgba(249,115,22,0.35)",
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            flexShrink: 0,
            background: "rgba(249,115,22,0.15)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ban size={14} style={{ color: C.orange }} />
        </div>
        <span style={{ fontFamily: FONT_DISPLAY, fontSize: 13, fontWeight: 700, color: C.orange }}>
          Tài khoản đã bị khóa
        </span>
      </div>
      {reason && (
        <p
          style={{
            fontFamily: FONT_BODY,
            fontSize: 12.5,
            color: "rgba(249,115,22,0.8)",
            lineHeight: 1.5,
            margin: 0,
            paddingLeft: 36,
          }}
        >
          {reason}
        </p>
      )}
    </motion.div>
  );
}

// ─── Validation helpers (match backend validators) ──────────────────────────
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HAS_UPPER = /[A-Z]/;
const HAS_LOWER = /[a-z]/;
const HAS_DIGIT = /[0-9]/;
const HAS_SPECIAL = /[!@#$%^&*]/;

function validateEmail(v) {
  if (!v.trim()) return "Email không được để trống";
  if (!EMAIL_RE.test(v.trim())) return "Email không hợp lệ";
  if (v.trim().length > 254) return "Email tối đa 254 ký tự";
  return "";
}

function validatePassword(v) {
  if (!v) return "Mật khẩu không được để trống";
  if (v.length < 8) return "Mật khẩu tối thiểu 8 ký tự";
  if (!HAS_UPPER.test(v)) return "Mật khẩu phải chứa ít nhất 1 chữ hoa";
  if (!HAS_LOWER.test(v)) return "Mật khẩu phải chứa ít nhất 1 chữ thường";
  if (!HAS_DIGIT.test(v)) return "Mật khẩu phải chứa ít nhất 1 số";
  if (!HAS_SPECIAL.test(v)) return "Mật khẩu phải chứa ít nhất 1 ký tự đặc biệt (!@#$%^&*)";
  if (new TextEncoder().encode(v).length > 72) return "Mật khẩu tối đa 72 byte";
  return "";
}

function validateConfirm(pass, confirm) {
  if (!confirm) return "Vui lòng xác nhận mật khẩu";
  if (pass !== confirm) return "Xác nhận mật khẩu không khớp";
  return "";
}

// ─── Shared UI ──────────────────────────────────────────────────────────────
function InputField({
  label,
  type = "text",
  value,
  onChange,
  onBlur,
  onEnter,
  placeholder,
  autoFocus,
  error,
  touched,
}) {
  const [focused, setFocused] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const isPass = type === "password";
  const hasError = touched && error;

  const borderColor = hasError ? C.borderE : focused ? C.borderF : C.border;
  const labelColor = hasError
    ? "rgba(229,24,30,0.9)"
    : focused
      ? "rgba(229,24,30,0.8)"
      : "#555";

  return (
    <div style={{ marginBottom: hasError ? 8 : 14 }}>
      {label && (
        <label
          style={{
            display: "block",
            marginBottom: 6,
            fontFamily: FONT_BODY,
            fontSize: 12.5,
            fontWeight: 600,
            color: labelColor,
            letterSpacing: "0.01em",
            transition: "color 0.2s ease",
          }}
        >
          {label}
        </label>
      )}
      <div style={{ position: "relative" }}>
        <input
          type={isPass && showPass ? "text" : type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            onBlur && onBlur();
          }}
          onKeyDown={(e) => e.key === "Enter" && onEnter && onEnter()}
          style={{
            width: "100%",
            padding: isPass ? "14px 44px 14px 16px" : "14px 16px",
            background: "rgba(255,255,255,0.04)",
            border: `1px solid ${borderColor}`,
            borderRadius: 12,
            color: C.text,
            outline: "none",
            fontFamily: FONT_BODY,
            fontSize: 14.5,
            // static, cheap focus ring (no animated blur)
            boxShadow: focused && !hasError ? `0 0 0 3px ${C.accentL}` : "0 0 0 0 transparent",
            transition: "border-color 0.2s ease, box-shadow 0.2s ease",
          }}
        />
        {isPass && (
          <button
            type="button"
            aria-label={showPass ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            onClick={() => setShowPass((v) => !v)}
            style={{
              position: "absolute",
              right: 12,
              top: "50%",
              transform: "translateY(-50%)",
              background: "none",
              border: "none",
              cursor: "pointer",
              color: C.sub,
              display: "flex",
              padding: 0,
            }}
          >
            {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        )}
      </div>
      <AnimatePresence>
        {hasError && (
          <motion.div
            initial={{ opacity: 0, height: 0, marginTop: 0 }}
            animate={{ opacity: 1, height: "auto", marginTop: 5 }}
            exit={{ opacity: 0, height: 0, marginTop: 0 }}
            transition={T_UI}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              fontFamily: FONT_BODY,
              fontSize: 11.5,
              color: "#ff6b6b",
              lineHeight: 1.4,
              overflow: "hidden",
            }}
          >
            <AlertCircle size={11} style={{ flexShrink: 0, marginTop: 1 }} />
            {error}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SubmitBtn({ loading, onClick, children, disabled }) {
  const idle = !loading && !disabled;
  return (
    <motion.button
      whileHover={idle ? { scale: 1.015 } : undefined}
      whileTap={idle ? { scale: 0.98 } : undefined}
      transition={TRANSITION_FAST}
      onClick={onClick}
      disabled={loading || disabled}
      style={{
        width: "100%",
        padding: "14px",
        marginTop: 6,
        borderRadius: 12,
        border: "none",
        cursor: idle ? "pointer" : "default",
        background: idle
          ? `linear-gradient(135deg, #ff2a31 0%, ${C.accent} 55%, #a80d12 100%)`
          : "rgba(229,24,30,0.4)",
        boxShadow: idle ? "0 10px 28px rgba(229,24,30,0.32)" : "none",
        color: "#fff",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        fontFamily: FONT_DISPLAY,
        fontSize: 14,
        fontWeight: 700,
        transition: "background 0.2s ease",
      }}
    >
      {loading ? (
        <motion.div
          variants={spinnerVariants}
          animate="animate"
          style={{
            width: 16,
            height: 16,
            borderRadius: "50%",
            border: "2px solid rgba(255,255,255,0.3)",
            borderTopColor: "#fff",
          }}
        />
      ) : (
        children
      )}
    </motion.button>
  );
}

function Notice({ tone = "error", children }) {
  const map = {
    error: { bg: "rgba(229,24,30,0.08)", bd: "rgba(229,24,30,0.2)", fg: "#ff6b6b", Icon: AlertCircle },
    success: { bg: "rgba(70,211,105,0.08)", bd: "rgba(70,211,105,0.2)", fg: C.green, Icon: Check },
  }[tone];
  return (
    <motion.div
      role={tone === "error" ? "alert" : "status"}
      variants={slideUpVariants}
      initial="hidden"
      animate="visible"
      transition={T_UI}
      style={{
        padding: "9px 12px",
        borderRadius: 6,
        marginBottom: 14,
        background: map.bg,
        border: `1px solid ${map.bd}`,
        fontFamily: FONT_BODY,
        fontSize: 12.5,
        color: map.fg,
        display: "flex",
        alignItems: tone === "error" ? "flex-start" : "center",
        gap: 8,
      }}
    >
      <map.Icon size={13} style={{ flexShrink: 0, marginTop: tone === "error" ? 1 : 0 }} />
      <span>{children}</span>
    </motion.div>
  );
}
const ErrorMsg = (p) => <Notice tone="error" {...p} />;
const SuccessMsg = (p) => <Notice tone="success" {...p} />;

function Divider({ text }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "18px 0" }}>
      <div style={{ flex: 1, height: 1, background: C.border }} />
      <span style={{ fontFamily: FONT_BODY, fontSize: 11, color: C.sub, whiteSpace: "nowrap" }}>
        {text}
      </span>
      <div style={{ flex: 1, height: 1, background: C.border }} />
    </div>
  );
}

function SuccessPanel({ title, hint }) {
  return (
    <motion.div
      variants={fadeInVariants}
      initial="hidden"
      animate="visible"
      transition={T_UI}
      style={{ textAlign: "center", padding: "28px 0" }}
    >
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: MOTION.duration.fast, ease: MOTION.ease.cinematic }}
        style={{
          width: 56,
          height: 56,
          borderRadius: "50%",
          margin: "0 auto 16px",
          background: "rgba(70,211,105,0.12)",
          border: "1px solid rgba(70,211,105,0.25)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Check size={24} style={{ color: C.green }} />
      </motion.div>
      <p style={{ fontSize: 17, fontWeight: 800, color: C.text, marginBottom: 6 }}>{title}</p>
      <p style={{ ...subStyle }}>{hint}</p>
    </motion.div>
  );
}

// ─── VIEWS ──────────────────────────────────────────────────────────────────
const isBannedError = (msg = "") => {
  const lower = msg.toLowerCase();
  return lower.includes("khóa") || lower.includes("locked");
};

// ── Login ────────────────────────────────────────────────────────────────────
function LoginView({ onSwitch, onOtp, navigate, from }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [banned, setBanned] = useState(null);
  const [touched, setTouched] = useState({});

  const { mutate: login, isPending: loading } = useLogin();

  const errors = {
    email: validateEmail(email),
    password: password ? "" : "Mật khẩu không được để trống",
  };

  const touch = (field) => setTouched((t) => ({ ...t, [field]: true }));
  const touchAll = () => setTouched({ email: true, password: true });
  const hasFieldErrors = Object.values(errors).some(Boolean);

  const submit = () => {
    touchAll();
    if (hasFieldErrors || loading) return;
    setError("");
    setBanned(null);

    login(
      { email: email.trim(), password },
      {
        onSuccess: (data) => {
          if (data.requiresOtp) {
            onOtp({ userId: data.userId, email: email.trim() });
            return;
          }
          navigate(postLoginPath(data.user, from), { replace: true });
        },
        onError: (e) => {
          const data = e.response?.data;
          const msg = extractErrorMessage(e, "Email hoặc mật khẩu không đúng");
          const isBanned =
            !!data?.banReason || e.response?.status === 403 || isBannedError(msg);
          if (isBanned) setBanned({ reason: data?.banReason || null });
          else setError(msg);
        },
      },
    );
  };

  return (
    <>
      <p style={titleStyle}>Chào mừng trở lại</p>
      <p style={{ ...subStyle, marginBottom: 24 }}>Đăng nhập để tiếp tục xem phim</p>

      <InputField
        label="Email"
        type="email"
        value={email}
        onChange={(v) => {
          setEmail(v);
          touch("email");
          setBanned(null);
          setError("");
        }}
        onBlur={() => touch("email")}
        onEnter={submit}
        placeholder="email@example.com"
        autoFocus
        error={errors.email}
        touched={touched.email}
      />
      <InputField
        label="Mật khẩu"
        type="password"
        value={password}
        onChange={(v) => {
          setPassword(v);
          touch("password");
          setBanned(null);
          setError("");
        }}
        onBlur={() => touch("password")}
        onEnter={submit}
        placeholder="••••••••"
        error={errors.password}
        touched={touched.password}
      />

      <div style={{ textAlign: "right", marginTop: 4, marginBottom: 14 }}>
        <button type="button" onClick={() => onSwitch("forgot")} style={linkBtnStyle}>
          Quên mật khẩu?
        </button>
      </div>

      {banned && <BannedMsg reason={banned.reason} />}
      {error && <ErrorMsg>{error}</ErrorMsg>}

      <SubmitBtn loading={loading} onClick={submit} disabled={!!banned}>
        <Play size={14} fill="#fff" /> Đăng nhập
      </SubmitBtn>

      <Divider text="Chưa có tài khoản?" />

      <button
        type="button"
        onClick={() => onSwitch("register")}
        style={ghostBtnStyle}
        onMouseEnter={hoverIn}
        onMouseLeave={hoverOut}
      >
        Tạo tài khoản mới
      </button>
    </>
  );
}

// ── Register ─────────────────────────────────────────────────────────────────
function RegisterView({ onSwitch, onRegisterOtp }) {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [touched, setTouched] = useState({});

  const { mutate: register, isPending: loading } = useRegister();

  const errors = {
    username: validateUsername(username),
    email: validateEmail(email),
    password: validatePassword(password),
    confirm: validateConfirm(password, confirm),
  };

  const touch = (field) => setTouched((t) => ({ ...t, [field]: true }));
  const touchAll = () =>
    setTouched({ username: true, email: true, password: true, confirm: true });
  const hasFieldErrors = Object.values(errors).some(Boolean);

  const submit = () => {
    touchAll();
    if (hasFieldErrors || loading) return;
    setError("");
    register(
      {
        email: email.trim(),
        username: username.trim(),
        password,
        confirmPassword: confirm,
      },
      {
        onSuccess: () => onRegisterOtp({ email: email.trim() }),
        onError: (e) => setError(extractErrorMessage(e, "Đăng ký thất bại, vui lòng thử lại")),
      },
    );
  };

  return (
    <>
      <p style={titleStyle}>Tạo tài khoản</p>
      <p style={{ ...subStyle, marginBottom: 22 }}>Miễn phí — bắt đầu xem phim ngay</p>

      <InputField
        label="Tên hiển thị"
        value={username}
        onChange={(v) => {
          setUsername(v);
          touch("username");
        }}
        onBlur={() => touch("username")}
        placeholder="Chỉ chữ, số, dấu _ (3–50 ký tự)"
        autoFocus
        error={errors.username}
        touched={touched.username}
      />
      <InputField
        label="Email"
        type="email"
        value={email}
        onChange={(v) => {
          setEmail(v);
          touch("email");
        }}
        onBlur={() => touch("email")}
        placeholder="email@example.com"
        error={errors.email}
        touched={touched.email}
      />
      <InputField
        label="Mật khẩu"
        type="password"
        value={password}
        onChange={(v) => {
          setPassword(v);
          touch("password");
          if (touched.confirm) touch("confirm");
        }}
        onBlur={() => touch("password")}
        placeholder="8+ ký tự, hoa, thường, số, ký tự đặc biệt"
        error={errors.password}
        touched={touched.password}
      />
      <InputField
        label="Xác nhận mật khẩu"
        type="password"
        value={confirm}
        onChange={(v) => {
          setConfirm(v);
          touch("confirm");
        }}
        onBlur={() => touch("confirm")}
        onEnter={submit}
        placeholder="Nhập lại mật khẩu"
        error={errors.confirm}
        touched={touched.confirm}
      />

      {error && <ErrorMsg>{error}</ErrorMsg>}

      <SubmitBtn loading={loading} onClick={submit}>
        <Check size={14} /> Tạo tài khoản
      </SubmitBtn>

      <Divider text="Đã có tài khoản?" />

      <button
        type="button"
        onClick={() => onSwitch("login")}
        style={ghostBtnStyle}
        onMouseEnter={hoverIn}
        onMouseLeave={hoverOut}
      >
        Đăng nhập
      </button>
    </>
  );
}

// ── OTP View ─────────────────────────────────────────────────────────────────
const OTP_LENGTH = 6;

function OtpView({ userId, email, navigate, from, onBack, mode = "login", onRegisterSuccess }) {
  const [digits, setDigits] = useState(() => Array(OTP_LENGTH).fill(""));
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(60);

  const { mutate: verifyLogin, isPending: verifyingLogin } = useVerifyLoginOtp();
  const { mutate: verifyRegister, isPending: verifyingRegister } = useVerifyRegisterOtp();
  const { mutate: resendOtp, isPending: resending } = useResendOtp();
  const loading = verifyingLogin || verifyingRegister;

  const code = digits.join("");
  const isRegister = mode === "register";

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const focusBox = (i) => document.getElementById(`otp-${i}`)?.focus();

  const handleChange = (i, raw) => {
    const val = raw.replace(/\D/g, "").slice(-1);
    setDigits((prev) => {
      const next = [...prev];
      next[i] = val;
      return next;
    });
    if (val && i < OTP_LENGTH - 1) focusBox(i + 1);
  };

  const submit = () => {
    if (code.length !== OTP_LENGTH) {
      setError("Mã OTP gồm 6 chữ số");
      return;
    }
    if (loading) return;
    setError("");
    const onError = (e) => setError(extractErrorMessage(e, "Mã OTP không đúng hoặc đã hết hạn"));

    if (isRegister) {
      verifyRegister(
        { email, code },
        { onSuccess: () => onRegisterSuccess && onRegisterSuccess(), onError },
      );
    } else {
      verifyLogin(
        { userId, code },
        {
          onSuccess: (data) => navigate(postLoginPath(data.user, from), { replace: true }),
          onError,
        },
      );
    }
  };

  const handleKeyDown = (i, e) => {
    if (e.key === "Backspace" && !digits[i] && i > 0) focusBox(i - 1);
    else if (e.key === "ArrowLeft" && i > 0) focusBox(i - 1);
    else if (e.key === "ArrowRight" && i < OTP_LENGTH - 1) focusBox(i + 1);
    else if (e.key === "Enter" && code.length === OTP_LENGTH) submit();
  };

  const handlePaste = (e) => {
    const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!text) return;
    e.preventDefault();
    const next = Array(OTP_LENGTH).fill("");
    text.split("").forEach((ch, idx) => {
      next[idx] = ch;
    });
    setDigits(next);
    focusBox(Math.min(text.length, OTP_LENGTH - 1));
  };

  const resend = () => {
    setSent(false);
    setError("");
    resendOtp(userId, {
      onSuccess: () => {
        setSent(true);
        setCooldown(60);
      },
      onError: (e) => setError(extractErrorMessage(e, "Không thể gửi lại OTP")),
    });
  };

  return (
    <>
      <button type="button" onClick={onBack} style={backBtnStyle}>
        <ArrowLeft size={14} /> Quay lại
      </button>

      <p style={{ ...titleStyle, marginBottom: 6 }}>
        {isRegister ? "Xác nhận email" : "Xác thực 2 bước"}
      </p>
      <p style={{ ...subStyle, marginBottom: 24 }}>
        {isRegister ? (
          <>
            Mã xác nhận đã gửi đến <strong style={{ color: C.text }}>{email}</strong>.<br />
            Nhập mã 6 chữ số để hoàn tất đăng ký.
          </>
        ) : (
          <>
            Mã OTP đang được gửi đến <strong style={{ color: C.text }}>{email}</strong>.<br />
            Nhập mã 6 chữ số để tiếp tục.
          </>
        )}
      </p>

      <motion.div
        variants={chipRowVariants}
        initial="hidden"
        animate="visible"
        style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 20 }}
      >
        {digits.map((d, i) => (
          <motion.input
            key={i}
            variants={chipVariants}
            id={`otp-${i}`}
            aria-label={`Chữ số ${i + 1}`}
            type="text"
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            autoFocus={i === 0}
            value={d}
            onChange={(e) => handleChange(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            onPaste={handlePaste}
            onFocus={(e) => e.target.select()}
            style={{
              width: 44,
              height: 52,
              textAlign: "center",
              background: C.input,
              border: `1px solid ${d ? C.borderF : C.border}`,
              borderRadius: 8,
              color: C.text,
              outline: "none",
              fontFamily: FONT_DISPLAY,
              fontSize: 20,
              fontWeight: 800,
              transition: "border-color 0.2s ease",
            }}
          />
        ))}
      </motion.div>

      {sent && <SuccessMsg>Đã gửi lại OTP</SuccessMsg>}
      {error && <ErrorMsg>{error}</ErrorMsg>}

      <SubmitBtn loading={loading} onClick={submit} disabled={code.length !== OTP_LENGTH}>
        Xác nhận
      </SubmitBtn>

      <div style={{ textAlign: "center", marginTop: 16 }}>
        {isRegister ? (
          <p style={{ ...subStyle, fontSize: 12.5 }}>
            Mã hết hạn hoặc chưa nhận được? Hãy bấm "Quay lại" và đăng ký lại để nhận mã mới.
          </p>
        ) : (
          <button
            type="button"
            onClick={resend}
            disabled={resending || cooldown > 0}
            style={{
              ...linkBtnStyle,
              fontSize: 12.5,
              cursor: resending || cooldown > 0 ? "default" : "pointer",
              opacity: cooldown > 0 ? 0.6 : 1,
            }}
          >
            {resending ? "Đang gửi..." : cooldown > 0 ? `Gửi lại mã sau ${cooldown}s` : "Gửi lại mã OTP"}
          </button>
        )}
      </div>
    </>
  );
}

// ── Forgot Password ───────────────────────────────────────────────────────────
function ForgotView({ onSwitch }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [touched, setTouched] = useState({});

  const { mutate: forgotPassword, isPending: loading } = useForgotPassword();

  const emailError = validateEmail(email);
  const touch = () => setTouched({ email: true });

  const submit = () => {
    touch();
    if (emailError || loading) return;
    setError("");
    forgotPassword(email.trim(), {
      onSuccess: () => setSent(true),
      onError: (e) => setError(extractErrorMessage(e, "Có lỗi xảy ra, vui lòng thử lại")),
    });
  };

  if (sent)
    return (
      <>
        <button type="button" onClick={() => onSwitch("reset", email)} style={backBtnStyle}>
          <ArrowLeft size={14} /> Quay lại
        </button>
        <SuccessMsg>Nếu email tồn tại, mã OTP đã được gửi</SuccessMsg>
        <p style={{ ...subStyle, marginBottom: 20 }}>
          Kiểm tra hộp thư <strong style={{ color: C.text }}>{email}</strong> và nhập mã OTP để đặt lại mật khẩu.
        </p>
        <SubmitBtn loading={false} onClick={() => onSwitch("reset", email)}>
          Nhập mã OTP
        </SubmitBtn>
      </>
    );

  return (
    <>
      <button type="button" onClick={() => onSwitch("login")} style={backBtnStyle}>
        <ArrowLeft size={14} /> Quay lại đăng nhập
      </button>

      <p style={{ ...titleStyle, marginBottom: 6 }}>Quên mật khẩu?</p>
      <p style={{ ...subStyle, marginBottom: 24 }}>
        Nhập email đăng ký, chúng tôi sẽ gửi mã OTP để đặt lại mật khẩu.
      </p>

      <InputField
        label="Email"
        type="email"
        value={email}
        onChange={(v) => {
          setEmail(v);
          setTouched({ email: true });
        }}
        onBlur={touch}
        onEnter={submit}
        placeholder="email@example.com"
        autoFocus
        error={emailError}
        touched={touched.email}
      />

      {error && <ErrorMsg>{error}</ErrorMsg>}

      <SubmitBtn loading={loading} onClick={submit}>
        Gửi mã OTP
      </SubmitBtn>
    </>
  );
}

// ── Reset Password ────────────────────────────────────────────────────────────
function ResetView({ email: initEmail, onSwitch }) {
  const [email, setEmail] = useState(initEmail || "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [touched, setTouched] = useState({});

  const { mutate: resetPassword, isPending: loading } = useResetPassword();

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => onSwitch("login"), 2000);
    return () => clearTimeout(t);
  }, [done, onSwitch]);

  const errors = {
    email: !initEmail ? validateEmail(email) : "",
    code: !code.trim()
      ? "Vui lòng nhập mã OTP"
      : code.replace(/\D/g, "").length !== 6
        ? "Mã OTP gồm 6 chữ số"
        : "",
    password: validatePassword(password),
    confirm: validateConfirm(password, confirm),
  };

  const touch = (field) => setTouched((t) => ({ ...t, [field]: true }));
  const touchAll = () => setTouched({ email: true, code: true, password: true, confirm: true });
  const hasFieldErrors = Object.values(errors).some(Boolean);

  const submit = () => {
    touchAll();
    if (hasFieldErrors || loading) return;
    setError("");
    resetPassword(
      { email: email.trim(), code, newPassword: password, confirmPassword: confirm },
      {
        onSuccess: () => setDone(true),
        onError: (e) => setError(extractErrorMessage(e, "Mã OTP không đúng hoặc đã hết hạn")),
      },
    );
  };

  if (done)
    return <SuccessPanel title="Đặt lại mật khẩu thành công!" hint="Đang chuyển về đăng nhập..." />;

  return (
    <>
      <button type="button" onClick={() => onSwitch("forgot")} style={backBtnStyle}>
        <ArrowLeft size={14} /> Quay lại
      </button>
      <p style={titleStyle}>Đặt lại mật khẩu</p>
      <p style={{ ...subStyle, marginBottom: 22 }}>Nhập mã OTP và mật khẩu mới của bạn.</p>

      {!initEmail && (
        <InputField
          label="Email"
          type="email"
          value={email}
          onChange={(v) => {
            setEmail(v);
            touch("email");
          }}
          onBlur={() => touch("email")}
          placeholder="email@example.com"
          error={errors.email}
          touched={touched.email}
        />
      )}
      <InputField
        label="Mã OTP"
        value={code}
        onChange={(v) => {
          setCode(v.replace(/\D/g, "").slice(0, 6));
          touch("code");
        }}
        onBlur={() => touch("code")}
        placeholder="6 chữ số"
        autoFocus={!!initEmail}
        error={errors.code}
        touched={touched.code}
      />
      <InputField
        label="Mật khẩu mới"
        type="password"
        value={password}
        onChange={(v) => {
          setPassword(v);
          touch("password");
          if (touched.confirm) touch("confirm");
        }}
        onBlur={() => touch("password")}
        placeholder="8+ ký tự, hoa, thường, số, ký tự đặc biệt"
        error={errors.password}
        touched={touched.password}
      />
      <InputField
        label="Xác nhận mật khẩu"
        type="password"
        value={confirm}
        onChange={(v) => {
          setConfirm(v);
          touch("confirm");
        }}
        onBlur={() => touch("confirm")}
        onEnter={submit}
        placeholder="Nhập lại mật khẩu"
        error={errors.confirm}
        touched={touched.confirm}
      />

      {error && <ErrorMsg>{error}</ErrorMsg>}
      <SubmitBtn loading={loading} onClick={submit}>
        Đặt lại mật khẩu
      </SubmitBtn>
    </>
  );
}

// ─── HERO PIECES ─────────────────────────────────────────────────────────────
const FEATURES = [
  { icon: Film, label: "Kho phim khổng lồ" },
  { icon: Zap, label: "Chất lượng Full HD" },
  { icon: Star, label: "Đánh giá cộng đồng" },
  { icon: Shield, label: "Không quảng cáo" },
];

const HEADLINE_LINES = [
  { text: "Trải nghiệm", accent: false },
  { text: "phim ảnh", accent: false },
  { text: "đỉnh cao.", accent: true },
];

const STATS = [
  { value: "10K+", label: "Phim & series" },
  { value: "4K", label: "Chất lượng" },
  { value: "0", label: "Quảng cáo" },
];

// ─── MAIN PAGE ───────────────────────────────────────────────────────────────
export default function LandingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const storedUser = useStoredUser();
  const reduced = useReducedMotion();
  const posters = LANDING_POSTERS;
  const from = safeReturnPath(location.state?.from);
  const [view, setView] = useState(location.state?.view === "register" ? "register" : "login");
  const [otpData, setOtpData] = useState(null);
  const [registerOtpData, setRegisterOtpData] = useState(null);
  const [resetEmail, setResetEmail] = useState("");

  useEffect(() => {
    if (storedUser) navigate(postLoginPath(storedUser, from), { replace: true });
  }, [storedUser, navigate, from]);

  const handleSwitch = useCallback((next, data) => {
    if (next === "reset") setResetEmail(data || "");
    setView(next);
  }, []);

  const handleOtp = ({ userId, email }) => {
    setOtpData({ userId, email });
    setView("otp");
  };

  const handleRegisterOtp = ({ email }) => {
    setRegisterOtpData({ email });
    setView("register-otp");
  };

  useEffect(() => {
    if (view !== "register-success") return;
    const t = setTimeout(() => setView("login"), 2000);
    return () => clearTimeout(t);
  }, [view]);

  const handleRegisterSuccess = () => setView("register-success");

  return (
    // reducedMotion="user": framer disables transform/layout animation when the
    // OS asks for reduced motion; opacity fades remain.
    <MotionConfig reducedMotion="user">
      <div
        style={{
          minHeight: "100vh",
          background: C.bg,
          color: C.text,
          display: "flex",
          flexDirection: "column",
          fontFamily: FONT_DISPLAY,
          position: "relative",
          overflow: "hidden",
        }}
      >
        <style>{`
          ${GOOGLE_FONTS}
          input::placeholder { color: #444; }
          input:-webkit-autofill { -webkit-box-shadow: 0 0 0 100px #0a0a0a inset !important; -webkit-text-fill-color: #f0f0f0 !important; }
          button:focus-visible, input:focus-visible { outline: 2px solid ${C.accent}; outline-offset: 2px; }
        `}</style>

        {/* Cinematic poster backdrop: alternating vertical poster columns behind the static vignette */}
        <div aria-hidden="true" style={{ position: "fixed", inset: 0, height: "100vh", pointerEvents: "none", overflow: "hidden" }}>
          <PosterWall posters={posters} />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "radial-gradient(60% 55% at 22% 40%, rgba(229,24,30,0.20), transparent 70%), radial-gradient(90% 80% at 50% 50%, rgba(0,0,0,0.35), #000 85%)",
            }}
          />
        </div>

        {/* NAVBAR */}
        <motion.nav
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={T_ENTER}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: isMobile ? "0 16px" : "0 40px",
            height: 60,
            flexShrink: 0,
            position: "relative",
            zIndex: 1,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 22, fontWeight: 900, color: C.accent, letterSpacing: "-0.02em" }}>
              UIA
            </span>
            <span style={{ fontSize: 18, fontWeight: 700, color: C.text, letterSpacing: "0.06em" }}>
              MOVIE
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 6 : 10 }}>
            <button
              type="button"
              onClick={() => setView("register")}
              aria-pressed={view === "register"}
              style={{
                padding: isMobile ? "7px 10px" : "8px 16px",
                borderRadius: 9,
                border: view === "register" ? "none" : `1px solid ${C.border}`,
                background: view === "register" ? `linear-gradient(135deg, #ff2a31, ${C.accent})` : "rgba(255,255,255,0.04)",
                color: view === "register" ? "#fff" : C.sub,
                fontFamily: FONT_DISPLAY,
                fontSize: isMobile ? 11 : 13,
                fontWeight: 700,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              Đăng ký
            </button>
            <button
              type="button"
              onClick={() => setView("login")}
              aria-pressed={view === "login"}
              style={{
                padding: isMobile ? "7px 10px" : "8px 16px",
                borderRadius: 9,
                border: view === "login" ? "none" : `1px solid ${C.border}`,
                background: view === "login" ? `linear-gradient(135deg, #ff2a31, ${C.accent})` : "rgba(255,255,255,0.04)",
                color: view === "login" ? "#fff" : C.sub,
                fontFamily: FONT_DISPLAY,
                fontSize: isMobile ? 11 : 13,
                fontWeight: 700,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              Đăng nhập
            </button>
          </div>
        </motion.nav>

        {/* MAIN */}
        <div
          style={{
            flex: 1,
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "1fr 420px",
            maxWidth: isMobile ? "100%" : 1060,
            width: "100%",
            margin: "0 auto",
            padding: isMobile ? "24px 16px" : "0 40px",
            alignItems: "center",
            gap: 0,
            position: "relative",
            zIndex: 1,
          }}
        >
          {!isMobile && (
            <div style={{ paddingRight: 64 }}>
              <motion.div
                variants={slideUpVariants}
                initial="hidden"
                animate="visible"
                transition={T_ENTER}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "5px 14px",
                  borderRadius: 40,
                  marginBottom: 28,
                  background: C.accentL,
                  border: "1px solid rgba(229,24,30,0.22)",
                }}
              >
                <div style={{ width: 6, height: 6, borderRadius: "50%", background: C.accent }} />
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: C.accent,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                  }}
                >
                  Xem phim không giới hạn
                </span>
              </motion.div>

              {/* Headline: line-by-line mask reveal (existing textLine variants) */}
              <motion.h1
                variants={textLinesContainerVariants}
                initial="hidden"
                animate="visible"
                style={{
                  fontSize: "clamp(40px, 4.5vw, 62px)",
                  fontWeight: 900,
                  lineHeight: 1.06,
                  letterSpacing: "-0.03em",
                  color: C.text,
                  marginBottom: 20,
                }}
              >
                {HEADLINE_LINES.map(({ text, accent }) => (
                  <span key={text} style={{ display: "block", overflow: "hidden", paddingBottom: "0.06em" }}>
                    <motion.span
                      variants={reduced ? fadeInVariants : textLineVariants}
                      style={{ display: "block", color: accent ? C.accent : C.text }}
                    >
                      {text}
                    </motion.span>
                  </span>
                ))}
              </motion.h1>

              <motion.p
                variants={slideUpVariants}
                initial="hidden"
                animate="visible"
                transition={{ ...T_ENTER, delay: 0.35 }}
                style={{
                  fontFamily: FONT_BODY,
                  fontSize: 15,
                  color: C.sub,
                  lineHeight: 1.75,
                  marginBottom: 36,
                  maxWidth: 380,
                }}
              >
                Kho phim khổng lồ, chất lượng HD, cộng đồng đánh giá sôi động.
              </motion.p>

              <motion.div
                variants={chipRowVariants}
                initial="hidden"
                animate="visible"
                style={{ display: "flex", gap: 40, marginBottom: 32 }}
              >
                {STATS.map(({ value, label }) => (
                  <motion.div key={label} variants={chipVariants}>
                    <div style={{ fontSize: 28, fontWeight: 900, color: C.text, letterSpacing: "-0.02em" }}>
                      {value}
                    </div>
                    <div style={{ fontFamily: FONT_BODY, fontSize: 12, color: C.sub, marginTop: 2 }}>{label}</div>
                  </motion.div>
                ))}
              </motion.div>

              <motion.div
                variants={chipRowVariants}
                initial="hidden"
                animate="visible"
                style={{ display: "flex", flexWrap: "wrap", gap: 10 }}
              >
                {FEATURES.map(({ icon: Icon, label }) => (
                  <motion.div
                    key={label}
                    variants={chipVariants}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 14px",
                      borderRadius: 999,
                      background: "rgba(255,255,255,0.05)",
                      border: `1px solid ${C.border}`,
                    }}
                  >
                    <Icon size={14} style={{ color: C.accent }} />
                    <span style={{ fontFamily: FONT_BODY, fontSize: 12.5, color: "#bbb" }}>{label}</span>
                  </motion.div>
                ))}
              </motion.div>
            </div>
          )}

          {/* Auth card */}
          <motion.div
            variants={slideUpVariants}
            initial="hidden"
            animate="visible"
            transition={{ ...T_ENTER, delay: isMobile ? 0 : 0.1 }}
            style={{
              position: "relative",
              background: "linear-gradient(180deg, rgba(24,24,24,0.82), rgba(13,13,13,0.86))",
              backdropFilter: "blur(20px) saturate(140%)",
              WebkitBackdropFilter: "blur(20px) saturate(140%)",
              borderRadius: 24,
              border: "1px solid rgba(255,255,255,0.09)",
              padding: isMobile ? "26px 20px" : "34px 32px",
              boxShadow: "0 40px 90px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.06)", // static
              width: "100%",
            }}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={view}
                style={{ width: "100%" }}
                variants={slideUpVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                transition={T_UI}
              >
                {view === "login" && (
                  <LoginView onSwitch={handleSwitch} onOtp={handleOtp} navigate={navigate} from={from} />
                )}
                {view === "register" && (
                  <RegisterView onSwitch={handleSwitch} onRegisterOtp={handleRegisterOtp} />
                )}
                {view === "otp" && (
                  <OtpView
                    userId={otpData?.userId}
                    email={otpData?.email}
                    navigate={navigate}
                    from={from}
                    onBack={() => setView("login")}
                    mode="login"
                  />
                )}
                {view === "register-otp" && (
                  <OtpView
                    email={registerOtpData?.email}
                    navigate={navigate}
                    from={from}
                    onBack={() => setView("register")}
                    mode="register"
                    onRegisterSuccess={handleRegisterSuccess}
                  />
                )}
                {view === "register-success" && (
                  <SuccessPanel title="Đăng ký thành công!" hint="Đang chuyển sang đăng nhập..." />
                )}
                {view === "forgot" && <ForgotView onSwitch={handleSwitch} />}
                {view === "reset" && <ResetView email={resetEmail} onSwitch={handleSwitch} />}
              </motion.div>
            </AnimatePresence>
          </motion.div>
        </div>

        {/* FOOTER */}
        <div
          style={{
            textAlign: "center",
            padding: "16px",
            borderTop: `1px solid ${C.border}`,
            fontFamily: FONT_BODY,
            fontSize: 11,
            color: C.dim,
            position: "relative",
            zIndex: 1,
          }}
        >
          © 2026 UIA Movie — All rights reserved
        </div>
      </div>
    </MotionConfig>
  );
}
