// مرحله‌های سفر یک مرسوله.
//  - مرسوله‌ی عادی: ۴ مرحله.
//  - «بار برگشتی» (Parcel.isReturnLoad): ۵ مرحله؛ مرحله‌ی ۲ آن «بار تحویل گرفته شد (جدید)» است و
//    مراحل بعد یکی جلوتر می‌روند. شماره‌ی مرحله (Parcel.stage) پس فقط همراه نوع مرسوله معنی دارد.
const STAGES = {
  1: "ثبت فاکتور",
  2: "ارسال شده",
  3: "رسید به مقصد",
  4: "تحویل گیرنده",
};
const RETURN_STAGES = {
  1: "ثبت فاکتور",
  2: "بار تحویل گرفته شد",
  3: "ارسال شد",
  4: "رسیده به باربری برگشت",
  5: "تحویل به فرستنده",
};

const STAGE_COUNT = Object.keys(STAGES).length;
const RETURN_STAGE_COUNT = Object.keys(RETURN_STAGES).length;

const stagesFor = (isReturn) => (isReturn ? RETURN_STAGES : STAGES);
const stageCountFor = (isReturn) => (isReturn ? RETURN_STAGE_COUNT : STAGE_COUNT);
// آخرین مرحله = «تحویل داده شد».
const finalStage = stageCountFor;

function stageLabel(stage, isReturn = false) {
  return stagesFor(isReturn)[stage] || "نامشخص";
}

function isValidStage(stage, isReturn = false) {
  return Number.isInteger(stage) && stage >= 1 && stage <= stageCountFor(isReturn);
}

// مرحله روی مقیاس ۴تایی عادی (برای وضعیت کلی فاکتور که مرسوله‌ی عادی و برگشتی را با هم می‌بیند):
// برگشتی ۲ (تحویل گرفته‌شده، هنوز نرفته) = ۱ ؛ ۳ -> ۲ ؛ ۴ -> ۳ ؛ ۵ -> ۴.
function normalizedStage(stage, isReturn = false) {
  return isReturn ? Math.max(1, Number(stage) - 1) : Number(stage);
}

// لیست مرحله‌ها برای نمایش در API/صفحه‌ی رهگیری: [{ stage, label }]
function stageList(isReturn = false) {
  return Object.entries(stagesFor(isReturn)).map(([stage, label]) => ({ stage: Number(stage), label }));
}

// آیا برای این تغییر مرسوله (قبل -> بعد) پیامک مرحله برود؟
//  - بدون عوض‌شدن نوع (عادی/برگشتی): forwardOnly=false => هر تغییر مرحله؛ forwardOnly=true => فقط به جلو.
//  - وقتی نوع عوض شده، شماره‌ی مرحله‌ها قابل‌مقایسه نیست: فقط وقتی پیشرفت واقعی (روی مقیاس ۴تایی) جلو رفته،
//    یا مرسوله تازه «برگشتی» شده و در مرحله‌ی ۲ است (پیامک «بار تحویل گرفته شد») پیامک می‌رود. برگشت از برگشتی به
//    عادی در حالت تحویل‌شده هیچ‌وقت پیامک تکراری نمی‌سازد.
function shouldNotifyStageChange(before, after, { forwardOnly = false } = {}) {
  const flipped = Boolean(before.isReturnLoad) !== Boolean(after.isReturnLoad);
  if (!flipped) return forwardOnly ? after.stage > before.stage : after.stage !== before.stage;
  const nb = normalizedStage(before.stage, before.isReturnLoad);
  const na = normalizedStage(after.stage, after.isReturnLoad);
  if (na > nb) return true;
  return Boolean(after.isReturnLoad) && after.stage === 2;
}

module.exports = {
  shouldNotifyStageChange,
  STAGES, RETURN_STAGES, STAGE_COUNT, RETURN_STAGE_COUNT,
  stagesFor, stageCountFor, finalStage, stageLabel, isValidStage, normalizedStage, stageList,
};
