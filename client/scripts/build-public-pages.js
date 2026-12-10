import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { SITE_URL, ICON_PATH, seoPages, seoTitle } from "../src/data/seo.js";
import { BRAND_SHORT } from "../src/data/siteInfo.js";

const dist = resolve("dist");
const shell = await readFile(resolve(dist, "index.html"), "utf8");
const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);
const paragraph = (value) => value ? `<p>${escape(value)}</p>` : "";
const link = (entry) => `<a href="${escape(entry.path || entry.to)}">${escape(entry.title || entry.label)}</a>`;

function head(page) {
  const title = seoTitle(page.title);
  const url = SITE_URL + page.path;
  const meta = (attr, key, value) => `<meta data-rh="true" ${attr}="${key}" content="${escape(value)}">`;
  return [
    `<title>${escape(title)}</title>`,
    meta("name", "description", page.description),
    `<link data-rh="true" rel="canonical" href="${escape(url)}">`,
    meta("property", "og:type", page.type || "website"),
    meta("property", "og:site_name", BRAND_SHORT),
    meta("property", "og:title", title),
    meta("property", "og:description", page.description),
    meta("property", "og:url", url),
    meta("property", "og:image", SITE_URL + ICON_PATH),
    meta("property", "og:locale", "fa_IR"),
    meta("name", "twitter:card", "summary"),
    meta("name", "twitter:title", title),
    meta("name", "twitter:description", page.description),
    meta("name", "twitter:image", SITE_URL + ICON_PATH),
    page.jsonLd && `<script data-rh="true" type="application/ld+json">${JSON.stringify(page.jsonLd).replace(/</g, "\\u003c")}</script>`,
  ].filter(Boolean).join("\n    ");
}

function body(page) {
  const sections = (page.sections || []).map((section) => `<section><h2>${escape(section.h2)}</h2>${paragraph(section.body)}${section.bullets ? `<ul>${section.bullets.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>` : ""}${section.link ? link(section.link) : ""}</section>`).join("");
  const links = page.links ? `<ul>${page.links.map((entry) => `<li>${link(entry)}${paragraph(entry.description)}</li>`).join("")}</ul>` : "";
  return `<main class="max-w-3xl mx-auto p-5 space-y-4"><h1 class="text-2xl font-bold">${escape(page.title)}</h1>${paragraph(page.intro || page.description)}${sections}${paragraph(page.conclusion)}${page.conclusionLink ? link(page.conclusionLink) : ""}${links}</main>`;
}

for (const page of Object.values(seoPages)) {
  const directory = resolve(dist, `.${page.path}`);
  await mkdir(directory, { recursive: true });
  const html = shell
    .replace(/<!-- seo:start -->[\s\S]*?<!-- seo:end -->/, () => head(page))
    .replace('<div id="root"></div>', () => `<div id="root">${body(page)}</div>`);
  await writeFile(resolve(directory, "index.html"), html);
}
await writeFile(resolve(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${Object.keys(seoPages).map((path) => `  <url><loc>${escape(SITE_URL + path)}</loc></url>`).join("\n")}
</urlset>
`);
