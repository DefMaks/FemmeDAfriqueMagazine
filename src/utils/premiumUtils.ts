// src/utils/premiumUtils.ts
import { Post } from '../models/Post';

export const ESPACE_TENDRESSE_CATEGORY_ID = 2483;
export const PREMIUM_TAG_ID = 20208;

/**
 * Un article est réservé aux abonnés s'il appartient à la catégorie "Espace Tendresse"
 * (d'office premium) OU s'il porte le tag WordPress "premium".
 */
export function isPremiumArticle(article?: Post | null): boolean {
  if (!article) return false;

  if (
    Array.isArray(article.categories) &&
    article.categories.includes(ESPACE_TENDRESSE_CATEGORY_ID)
  ) {
    return true;
  }

  if (
    Array.isArray(article.tags) &&
    article.tags.includes(PREMIUM_TAG_ID)
  ) {
    return true;
  }

  const embeddedTerms = Array.isArray(article._embedded?.['wp:term'])
    ? (article._embedded['wp:term'] as any[]).flat().filter(Boolean)
    : [];

  return embeddedTerms.some(
    (term) =>
      (term?.taxonomy === 'category' &&
        (term?.slug === 'espace-tendresse' || term?.id === ESPACE_TENDRESSE_CATEGORY_ID)) ||
      (term?.taxonomy === 'post_tag' &&
        (term?.slug === 'premium' || term?.id === PREMIUM_TAG_ID))
  );
}

/**
 * Ne conserve que les premiers paragraphes HTML d'un article réservé aux abonnés.
 */
export function truncateArticleHtml(html: string, paragraphs = 2): string {
  if (!html) return '';
  const parts = html.split(/<\/p>/i);
  if (parts.length <= paragraphs) return html;
  return parts.slice(0, paragraphs).join('</p>') + '</p>';
}
