const fs = require("node:fs/promises");
const path = require("node:path");
const multer = require("multer");
const root = path.resolve(__dirname, "../../private-task-files");
const limit = 5 * 1024 * 1024;
const parse = multer({storage: multer.memoryStorage(), limits: {
  fileSize: limit + 1, files: 1, fields: 8, fieldSize: 30000
}}).single("attachment");

function upload(req, res, next) {
  parse(req, res, err => {
    if (err?.code === "LIMIT_FILE_SIZE" || req.file?.size > limit)
      return res.status(413).json({error:"حجم پیوست نباید بیشتر از ۵ مگابایت باشد."});
    if (err || req.file?.size === 0)
      return res.status(400).json({error:"یک فایل غیرخالی انتخاب کنید."});
    next();
  });
}

const key = task => task.id + "-" + task.createdAt.getTime();
async function list() {
  const files = new Map();
  const entries = await fs.readdir(root).catch(e => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
  for (const entry of entries) {
    const match = /^(\d+-\d+)--(.+)\.bin$/.exec(entry);
    if (match) files.set(match[1], {name:match[2], path:path.join(root,entry)});
  }
  return files;
}
async function save(task, file) {
  await fs.mkdir(root, {recursive:true, mode:0o700});
  const decoded = Buffer.from(file.originalname,"latin1").toString("utf8");
  const name = (decoded.includes("�") ? file.originalname : decoded)
    .replace(/[\x00-\x1f\\/:*?"<>|\u202a-\u202e\u2066-\u2069]/g,"_").trim() || "attachment";
  const target = path.join(root, key(task) + "--" + [...name].slice(-54).join("") + ".bin");
  await fs.writeFile(target,file.buffer,{flag:"wx",mode:0o600});
  return target;
}
module.exports = {upload, key, list, save, discard: target => fs.unlink(target)};
