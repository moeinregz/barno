// The five stages of a shipment's journey. Edit the labels here to match
// your own operation - nothing else in the backend needs to change.
const STAGES = {
  1: "ثبت بار",
  2: "بارگیری از فرستنده",
  3: "در حال حمل",
  4: "رسیده به مقصد",
  5: "تحویل به گیرنده",
};

const STAGE_COUNT = Object.keys(STAGES).length;

function stageLabel(stage) {
  return STAGES[stage] || "نامشخص";
}

function isValidStage(stage) {
  return Number.isInteger(stage) && stage >= 1 && stage <= STAGE_COUNT;
}

module.exports = { STAGES, STAGE_COUNT, stageLabel, isValidStage };
