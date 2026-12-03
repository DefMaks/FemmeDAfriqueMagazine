import { useState, useEffect } from 'react';
import { getCategories, getCategoryById, getTagById, getTags } from '../services/api';
import { decodeHtmlEntities } from '../utils/textUtils';

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string;
  count: number;
}

export interface Tag {
  id: number;
  name: string;
  slug: string;
  description: string;
  count: number;
}

// Cache partagé au niveau module pour éviter tout flash d'ID lors de l'ouverture d'un article
let sharedCategoriesCache: Category[] = [];
let sharedTagsCache: Tag[] = [];
const sharedFetchedCategories = new Map<number, Category>();
const sharedFetchedTags = new Map<number, Tag>();
const pendingCategoryFetches = new Set<number>();
const pendingTagFetches = new Set<number>();

export const useTaxonomyMapping = () => {
  const [categories, setCategories] = useState<Category[]>(sharedCategoriesCache);
  const [tags, setTags] = useState<Tag[]>(sharedTagsCache);
  const [loading, setLoading] = useState(sharedCategoriesCache.length === 0);
  const [fetchedCategories, setFetchedCategories] = useState<Map<number, Category>>(
    () => new Map(sharedFetchedCategories)
  );
  const [fetchedTags, setFetchedTags] = useState<Map<number, Tag>>(
    () => new Map(sharedFetchedTags)
  );

  useEffect(() => {
    let isMounted = true;

    const loadTaxonomies = async () => {
      try {
        if (sharedCategoriesCache.length === 0) {
          setLoading(true);
        }

        const [categoriesData, tagsData] = await Promise.all([
          getCategories(),
          getTags(),
        ]);

        if (!isMounted) return;

        const nextCategories = Array.isArray(categoriesData) ? categoriesData : [];
        const nextTags = Array.isArray(tagsData) ? tagsData : [];

        sharedCategoriesCache = nextCategories;
        sharedTagsCache = nextTags;
        setCategories(nextCategories);
        setTags(nextTags);
      } catch (error) {
        console.error('Erreur chargement taxonomies:', error);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadTaxonomies();

    return () => {
      isMounted = false;
    };
  }, []);

  // Récupérer une catégorie individuellement si absente de la liste initiale
  const fetchCategoryById = async (categoryId: number) => {
    if (pendingCategoryFetches.has(categoryId) || sharedFetchedCategories.has(categoryId)) {
      return;
    }
    pendingCategoryFetches.add(categoryId);
    try {
      const catData = await getCategoryById(categoryId);
      if (catData && catData.id) {
        sharedFetchedCategories.set(categoryId, catData);
        setFetchedCategories(new Map(sharedFetchedCategories));
      }
    } catch (error) {
      console.error(`Erreur récupération catégorie ${categoryId}:`, error);
    } finally {
      pendingCategoryFetches.delete(categoryId);
    }
  };

  // Récupérer un tag individuellement et le mettre en cache
  const fetchTagById = async (tagId: number) => {
    if (pendingTagFetches.has(tagId) || sharedFetchedTags.has(tagId)) {
      return;
    }
    pendingTagFetches.add(tagId);
    try {
      const tagData = await getTagById(tagId);
      if (tagData && tagData.id) {
        sharedFetchedTags.set(tagId, tagData);
        setFetchedTags(new Map(sharedFetchedTags));
      }
    } catch (error) {
      console.error(`Erreur récupération tag ${tagId}:`, error);
    } finally {
      pendingTagFetches.delete(tagId);
    }
  };

  // Mapper ID de catégorie vers nom (sans jamais afficher d'ID brut)
  const getCategoryName = (categoryId: number): string => {
    const category = categories.find(cat => cat.id === categoryId) || fetchedCategories.get(categoryId);
    if (category?.name) {
      return decodeHtmlEntities(category.name);
    }

    if (!loading) {
      fetchCategoryById(categoryId);
    }

    return '';
  };

  // Mapper ID de tag vers nom (sans jamais afficher d'ID brut)
  const getTagName = (tagId: number): string => {
    const tag = tags.find(item => item.id === tagId) || fetchedTags.get(tagId);
    if (tag?.name) {
      return decodeHtmlEntities(tag.name);
    }

    if (!loading) {
      fetchTagById(tagId);
    }

    return '';
  };

  // Obtenir les détails complets d'une catégorie
  const getCategoryDetails = (categoryId: number): Category | null => {
    return categories.find(cat => cat.id === categoryId) || fetchedCategories.get(categoryId) || null;
  };

  // Obtenir les détails complets d'un tag
  const getTagDetails = (tagId: number): Tag | null => {
    return tags.find(item => item.id === tagId) || fetchedTags.get(tagId) || null;
  };

  return {
    categories,
    tags,
    loading,
    getCategoryName,
    getTagName,
    getCategoryDetails,
    getTagDetails,
  };
};
