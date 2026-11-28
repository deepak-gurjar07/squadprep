import { useEffect } from 'react';

interface SEOProps {
  title: string;
  description?: string;
  keywords?: string;
  noIndex?: boolean;
}

const SITE_ORIGIN = 'https://squadprep.vercel.app';

function upsertMeta(selector: string, attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
  return el;
}

function upsertLink(rel: string, href: string) {
  let el = document.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
  return el;
}

export default function SEO({ title, description, keywords, noIndex }: SEOProps) {
  useEffect(() => {
    const fullTitle = `${title} | SquadPrep`;
    const originalTitle = document.title;
    document.title = fullTitle;

    const originalDescription = document
      .querySelector('meta[name="description"]')
      ?.getAttribute('content') ?? null;
    if (description) upsertMeta('meta[name="description"]', 'name', 'description', description);

    const originalKeywords = document
      .querySelector('meta[name="keywords"]')
      ?.getAttribute('content') ?? null;
    if (keywords) upsertMeta('meta[name="keywords"]', 'name', 'keywords', keywords);

    const originalOgTitle = document
      .querySelector('meta[property="og:title"]')
      ?.getAttribute('content') ?? null;
    upsertMeta('meta[property="og:title"]', 'property', 'og:title', fullTitle);

    const originalOgDesc = document
      .querySelector('meta[property="og:description"]')
      ?.getAttribute('content') ?? null;
    if (description) upsertMeta('meta[property="og:description"]', 'property', 'og:description', description);

    const originalOgUrl = document
      .querySelector('meta[property="og:url"]')
      ?.getAttribute('content') ?? null;
    const canonicalHref = `${SITE_ORIGIN}${window.location.pathname}`;
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalHref);

    const originalCanonical = document
      .querySelector('link[rel="canonical"]')
      ?.getAttribute('href') ?? null;
    upsertLink('canonical', canonicalHref);

    const originalRobots = document
      .querySelector('meta[name="robots"]')
      ?.getAttribute('content') ?? null;
    if (noIndex) upsertMeta('meta[name="robots"]', 'name', 'robots', 'noindex, nofollow');

    return () => {
      document.title = originalTitle;
      if (originalDescription !== null)
        document.querySelector('meta[name="description"]')?.setAttribute('content', originalDescription);
      if (originalKeywords !== null)
        document.querySelector('meta[name="keywords"]')?.setAttribute('content', originalKeywords);
      if (originalOgTitle !== null)
        document.querySelector('meta[property="og:title"]')?.setAttribute('content', originalOgTitle);
      if (originalOgDesc !== null)
        document.querySelector('meta[property="og:description"]')?.setAttribute('content', originalOgDesc);
      if (originalOgUrl !== null)
        document.querySelector('meta[property="og:url"]')?.setAttribute('content', originalOgUrl);
      if (originalCanonical !== null)
        document.querySelector('link[rel="canonical"]')?.setAttribute('href', originalCanonical);
      if (originalRobots !== null)
        document.querySelector('meta[name="robots"]')?.setAttribute('content', originalRobots);
    };
  }, [title, description, keywords, noIndex]);

  return null;
}
