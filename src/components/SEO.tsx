import { useEffect } from 'react';

interface SEOProps {
  title: string;
  description?: string;
  keywords?: string;
  noIndex?: boolean;
  canonicalPath?: string;
  ogImage?: string;
}

const SITE_ORIGIN = 'https://squadprep.vercel.app';
const DEFAULT_DESCRIPTION =
  'Practice free CDS, NDA, AFCAT & CAPF previous-year papers, full-length mocks, and topic-wise quizzes offline with performance analytics on SquadPrep.';
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/brand/logo-1024.png`;

function normalizeCanonicalPath(pathname: string): string {
  const cleaned = pathname.replace(/\/+$/, '');
  return cleaned === '' ? '/' : cleaned;
}

function formatTitle(title: string): string {
  const trimmed = title.trim();
  if (/squadprep/i.test(trimmed)) return trimmed;
  return `${trimmed} | SquadPrep`;
}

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

export default function SEO({
  title,
  description,
  keywords,
  noIndex = false,
  canonicalPath,
  ogImage,
}: SEOProps) {
  useEffect(() => {
    const fullTitle = formatTitle(title);
    const resolvedDescription = description?.trim() || DEFAULT_DESCRIPTION;
    const resolvedImage = ogImage
      ? ogImage.startsWith('http')
        ? ogImage
        : `${SITE_ORIGIN}${ogImage.startsWith('/') ? ogImage : `/${ogImage}`}`
      : DEFAULT_OG_IMAGE;

    const normalizedPath = normalizeCanonicalPath(canonicalPath ?? window.location.pathname);
    const canonicalHref = normalizedPath === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${normalizedPath}`;

    document.title = fullTitle;

    upsertMeta('meta[name="description"]', 'name', 'description', resolvedDescription);
    if (keywords) {
      upsertMeta('meta[name="keywords"]', 'name', 'keywords', keywords);
    }

    // OpenGraph tags
    upsertMeta('meta[property="og:type"]', 'property', 'og:type', 'website');
    upsertMeta('meta[property="og:site_name"]', 'property', 'og:site_name', 'SquadPrep');
    upsertMeta('meta[property="og:title"]', 'property', 'og:title', fullTitle);
    upsertMeta('meta[property="og:description"]', 'property', 'og:description', resolvedDescription);
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalHref);
    upsertMeta('meta[property="og:image"]', 'property', 'og:image', resolvedImage);

    // Twitter / X card tags
    upsertMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
    upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', fullTitle);
    upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', resolvedDescription);
    upsertMeta('meta[name="twitter:image"]', 'name', 'twitter:image', resolvedImage);

    // Canonical URL
    upsertLink('canonical', canonicalHref);

    // Robots directive (always explicitly reset so SPA navigation never leaks stale noindex)
    upsertMeta(
      'meta[name="robots"]',
      'name',
      'robots',
      noIndex ? 'noindex, nofollow' : 'index, follow',
    );
  }, [title, description, keywords, noIndex, canonicalPath, ogImage]);

  return null;
}
