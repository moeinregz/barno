import { Helmet } from "react-helmet-async";
import { ICON_PATH, SITE_URL, seoPages, seoTitle } from "../data/seo";
import { BRAND_SHORT } from "../data/siteInfo";

export default function SeoHead({ path = "/", title, noindex = false }) {
  const page = seoPages[path];
  const fullTitle = seoTitle(page?.title || title);
  const url = `${SITE_URL}${path}`;
  return (
    <Helmet>
      <title>{fullTitle}</title>
      {page?.description && <meta name="description" content={page.description} />}
      {!noindex && <link rel="canonical" href={url} />}
      {noindex && <meta name="robots" content="noindex, follow" />}
      <meta property="og:type" content={page?.type || "website"} />
      <meta property="og:site_name" content={BRAND_SHORT} />
      <meta property="og:title" content={fullTitle} />
      {page?.description && <meta property="og:description" content={page.description} />}
      <meta property="og:url" content={url} />
      <meta property="og:image" content={SITE_URL + ICON_PATH} />
      <meta property="og:locale" content="fa_IR" />
      <meta name="twitter:card" content="summary" />
      <meta name="twitter:title" content={fullTitle} />
      {page?.description && <meta name="twitter:description" content={page.description} />}
      <meta name="twitter:image" content={SITE_URL + ICON_PATH} />
      {page?.jsonLd && <script type="application/ld+json">{JSON.stringify(page.jsonLd)}</script>}
    </Helmet>
  );
}
