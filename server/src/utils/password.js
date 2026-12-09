// اعتبارسنجی قدرت رمز عبور - هم موقع ساخت کاربر جدید (توسط ادمین) و هم
// موقع تغییر/بازیابی رمز استفاده می‌شود، تا قانون یکسانی همه‌جا اعمال شود.
//
// شرط‌ها:
//   - حداقل ۸ کاراکتر
//   - حداقل یک حرف بزرگ (A-Z)
//   - حداقل یک حرف کوچک (a-z)
//   - حداقل یک عدد (0-9)
//   - حداقل یک کاراکتر خاص (غیر حرف/عدد)

const MIN_LENGTH = 8;
const SPECIAL_CHAR_REGEX = /[^A-Za-z0-9]/;

function checkPasswordRules(password) {
  const value = String(password || "");
  return {
    minLength: value.length >= MIN_LENGTH,
    hasUppercase: /[A-Z]/.test(value),
    hasLowercase: /[a-z]/.test(value),
    hasNumber: /[0-9]/.test(value),
    hasSpecialChar: SPECIAL_CHAR_REGEX.test(value),
  };
}

const RULE_LABELS = {
  minLength: `حداقل ${MIN_LENGTH} کاراکتر`,
  hasUppercase: "حداقل یک حرف بزرگ انگلیسی (A-Z)",
  hasLowercase: "حداقل یک حرف کوچک انگلیسی (a-z)",
  hasNumber: "حداقل یک عدد",
  hasSpecialChar: "حداقل یک کاراکتر خاص (مثل !@#$%)",
};

// برمی‌گرداند: { valid: boolean, message?: string, rules }
function validatePasswordStrength(password) {
  const rules = checkPasswordRules(password);
  const failed = Object.keys(rules).filter((key) => !rules[key]);

  if (failed.length === 0) {
    return { valid: true, rules };
  }

  return {
    valid: false,
    message: `رمز عبور باید شرایط زیر را داشته باشد: ${failed.map((k) => RULE_LABELS[k]).join("، ")}`,
    rules,
  };
}

module.exports = { validatePasswordStrength, checkPasswordRules, MIN_LENGTH };
