// همان قوانین سمت سرور (server/src/utils/password.js) - برای نمایش
// چک‌لیست زنده‌ی قدرت رمز عبور حین تایپ.
export const PASSWORD_MIN_LENGTH = 8;

export function checkPasswordRules(password) {
  const value = String(password || "");
  return {
    minLength: value.length >= PASSWORD_MIN_LENGTH,
    hasUppercase: /[A-Z]/.test(value),
    hasLowercase: /[a-z]/.test(value),
    hasNumber: /[0-9]/.test(value),
    hasSpecialChar: /[^A-Za-z0-9]/.test(value),
  };
}

export const PASSWORD_RULE_LABELS = [
  { key: "minLength", label: `حداقل ${PASSWORD_MIN_LENGTH} کاراکتر` },
  { key: "hasUppercase", label: "یک حرف بزرگ انگلیسی (A-Z)" },
  { key: "hasLowercase", label: "یک حرف کوچک انگلیسی (a-z)" },
  { key: "hasNumber", label: "یک عدد" },
  { key: "hasSpecialChar", label: "یک کاراکتر خاص (مثل !@#$%)" },
];

export function isPasswordValid(password) {
  const rules = checkPasswordRules(password);
  return Object.values(rules).every(Boolean);
}
