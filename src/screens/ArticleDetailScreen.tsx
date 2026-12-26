// src/screens/ArticleDetailScreen.tsx
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
  Share,
  StyleSheet,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import RenderHtml from 'react-native-render-html';

import { RootStackParamList } from '../navigation/RootNavigator';
import { Colors } from '../theme/colors';
import { Post } from '../models/Post';
import { savedArticlesService } from '../services/supabaseService';
import { readingHistoryService } from '../services/readingHistoryService';
import { profileService } from '../services/profileService';
import { CommentsSection } from '../components/CommentsSection';
import { getAds, api, getArticle, getPostBySlug } from '../services/api';
import { AppImage } from '../components/AppImage';
import { analyticsService } from '../services/analytics.simple';
import { useTaxonomyMapping } from '../hooks/useTaxonomyMapping';
import { InlineAdBanner } from '../components/InlineAdBanner';
import { ReclamationModal } from '../components/ReclamationModal';
import { decodeHtmlEntities, getShareMessage } from '../utils/textUtils';
import { isPremiumArticle, truncateArticleHtml, PREMIUM_TAG_ID } from '../utils/premiumUtils';

const { width } = Dimensions.get('window');
const screenWidth = Dimensions.get('window').width;
const ARTICLE_CONTENT_WIDTH = screenWidth - 40;
const ARTICLE_WIDE_WIDTH = screenWidth - 16;
const ARTICLE_SIDE_MAX_WIDTH = Math.round(ARTICLE_CONTENT_WIDTH * 0.86);

const appendDomClass = (el: any, className: string) => {
  const existing = String(el?.attribs?.class || '').trim();
  const list = existing ? existing.split(/\s+/) : [];
  if (!list.includes(className)) {
    el.attribs = {
      ...(el.attribs || {}),
      class: existing ? `${existing} ${className}` : className,
    };
  }
};

const collectTagDescendants = (node: any, out: any[] = []): any[] => {
  if (!Array.isArray(node?.children)) return out;
  for (const child of node.children) {
    if (child?.type === 'tag') {
      out.push(child);
      collectTagDescendants(child, out);
    }
  }
  return out;
};

const HTML_DOM_VISITORS = {
  onElement: (element: any) => {
    const tagName = element?.name;
    if (tagName !== 'figure' && tagName !== 'div') return;

    const rawClass = String(element?.attribs?.class || '');
    const classList = rawClass ? rawClass.split(/\s+/) : [];
    const isFigureWrapper =
      tagName === 'figure' ||
      classList.includes('wp-block-image') ||
      classList.includes('wp-caption');

    if (!isFigureWrapper) return;

    let align: 'full' | 'wide' | 'center' | 'left' | 'right' | null = null;
    if (classList.includes('alignfull')) align = 'full';
    else if (classList.includes('alignwide')) align = 'wide';
    else if (classList.includes('aligncenter')) align = 'center';
    else if (classList.includes('alignleft')) align = 'left';
    else if (classList.includes('alignright')) align = 'right';

    const descendants = collectTagDescendants(element);
    for (const child of descendants) {
      if (child.name === 'img') {
        appendDomClass(child, 'fam-figure-img');
        if (align) {
          appendDomClass(child, `fam-img-${align}`);
        }
      } else if (
        child.name === 'figcaption' ||
        String(child?.attribs?.class || '').includes('wp-caption-text')
      ) {
        if (align) {
          appendDomClass(child, `fam-cap-${align}`);
        }
      }
    }
  },
};

const HTML_DEFAULT_TEXT_PROPS = {
  selectable: false,
  textBreakStrategy: 'simple' as const,
};

const HTML_BASE_STYLE = {
  fontSize: 17,
  lineHeight: 28,
  color: Colors.text,
};

const computeHtmlEmbeddedMaxWidth = (availableWidth: number, tagName: string) =>
  tagName === 'img' ? screenWidth : availableWidth;

const HTML_TAGS_STYLES: any = {
  img: {
    maxWidth: ARTICLE_CONTENT_WIDTH,
    borderRadius: 10,
    marginVertical: 12,
    overflow: 'hidden',
  },
  figure: {
    marginVertical: 16,
    marginHorizontal: 0,
    padding: 0,
    width: '100%',
    alignSelf: 'center',
  },
  p: { marginBottom: 15, marginTop: 5, fontSize: 17, lineHeight: 28 },
  strong: { fontWeight: '700' },
  h1: { fontSize: 24, fontWeight: '700', marginBottom: 10, marginTop: 20 },
  h2: { fontSize: 22, fontWeight: '700', marginBottom: 10, marginTop: 18 },
  h3: { fontSize: 20, fontWeight: '700', marginBottom: 10, marginTop: 16 },
  h4: { fontSize: 18, fontWeight: '700', marginBottom: 10, marginTop: 14 },
  h5: { fontSize: 16, fontWeight: '700', marginBottom: 10 },
  h6: { fontSize: 14, fontWeight: '700', marginBottom: 10 },
  em: { fontStyle: 'italic' },
  a: { color: Colors.primary, textDecorationLine: 'underline' },
  blockquote: {
    borderLeftWidth: 4,
    borderLeftColor: Colors.primary,
    paddingLeft: 16,
    marginVertical: 16,
    fontStyle: 'italic',
    backgroundColor: '#f5f5f5',
    padding: 12,
    borderRadius: 8,
  },
  ul: { marginVertical: 10 },
  ol: { marginVertical: 10 },
  li: { marginBottom: 8 },
  figcaption: {
    fontSize: 13,
    lineHeight: 19,
    fontStyle: 'italic',
    color: Colors.textSecondary,
    textAlign: 'left',
    marginTop: 8,
    marginBottom: 4,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderLeftWidth: 2.5,
    borderLeftColor: Colors.primary,
    backgroundColor: '#F7F5F2',
    borderTopRightRadius: 6,
    borderBottomRightRadius: 6,
    width: '100%',
  },
};

const HTML_CLASSES_STYLES: any = {
  'wp-block-image': {
    backgroundColor: 'transparent',
    marginVertical: 16,
    marginHorizontal: 0,
    width: '100%',
  },
  'wp-block-gallery': {
    marginVertical: 16,
    width: '100%',
  },
  'wp-caption': {
    marginVertical: 16,
    width: '100%',
  },
  aligncenter: {
    alignSelf: 'center',
    alignItems: 'center',
    width: '100%',
  },
  alignleft: {
    alignSelf: 'flex-start',
    alignItems: 'flex-start',
    maxWidth: ARTICLE_SIDE_MAX_WIDTH,
    width: 'auto',
  },
  alignright: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
    maxWidth: ARTICLE_SIDE_MAX_WIDTH,
    width: 'auto',
  },
  alignwide: {
    alignSelf: 'center',
    alignItems: 'center',
    width: ARTICLE_WIDE_WIDTH,
    marginHorizontal: -12,
  },
  alignfull: {
    alignSelf: 'center',
    alignItems: 'center',
    width: screenWidth,
    marginHorizontal: -20,
  },
  'fam-figure-img': {
    marginVertical: 0,
  },
  'fam-img-center': {
    alignSelf: 'center',
    maxWidth: ARTICLE_CONTENT_WIDTH,
  },
  'fam-img-left': {
    alignSelf: 'flex-start',
    maxWidth: ARTICLE_SIDE_MAX_WIDTH,
  },
  'fam-img-right': {
    alignSelf: 'flex-end',
    maxWidth: ARTICLE_SIDE_MAX_WIDTH,
  },
  'fam-img-wide': {
    alignSelf: 'center',
    width: ARTICLE_WIDE_WIDTH,
    maxWidth: ARTICLE_WIDE_WIDTH,
    borderRadius: 10,
  },
  'fam-img-full': {
    alignSelf: 'center',
    width: screenWidth,
    maxWidth: screenWidth,
    borderRadius: 0,
  },
  'wp-element-caption': {
    fontSize: 13,
    lineHeight: 19,
    fontStyle: 'italic',
    color: Colors.textSecondary,
    textAlign: 'left',
    marginTop: 8,
    marginBottom: 4,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderLeftWidth: 2.5,
    borderLeftColor: Colors.primary,
    backgroundColor: '#F7F5F2',
    borderTopRightRadius: 6,
    borderBottomRightRadius: 6,
    width: '100%',
  },
  'wp-caption-text': {
    fontSize: 13,
    lineHeight: 19,
    fontStyle: 'italic',
    color: Colors.textSecondary,
    textAlign: 'left',
    marginTop: 8,
    marginBottom: 4,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderLeftWidth: 2.5,
    borderLeftColor: Colors.primary,
    backgroundColor: '#F7F5F2',
    borderTopRightRadius: 6,
    borderBottomRightRadius: 6,
    width: '100%',
  },
  'fam-cap-center': {
    textAlign: 'center',
    borderLeftWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E2DC',
    backgroundColor: 'transparent',
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  'fam-cap-left': {
    textAlign: 'left',
    borderLeftWidth: 2.5,
    borderLeftColor: Colors.primary,
    borderRightWidth: 0,
  },
  'fam-cap-right': {
    textAlign: 'right',
    borderLeftWidth: 0,
    borderRightWidth: 2.5,
    borderRightColor: Colors.primary,
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
    borderTopLeftRadius: 6,
    borderBottomLeftRadius: 6,
  },
  'fam-cap-wide': {
    width: ARTICLE_WIDE_WIDTH,
  },
  'fam-cap-full': {
    marginHorizontal: 16,
    width: screenWidth - 32,
  },
  MsoNormal: { fontSize: 17, color: Colors.text, lineHeight: 28 },
};

const allowComments = false;

// Zone ID pour les pubs dans l'écran de lecture
const IN_READ_AD_ZONE_ID = 18751;

// Cache mémoire des avatars vérifiés par ID d'auteur (contourne le bug mpp_avatar dans _embedded)
const authorAvatarCache = new Map<number, string | null>();

const getAuthorInitials = (name?: string): string => {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const getSafeGravatarUrl = (author: any): string | null => {
  const raw = author?.avatar_urls?.['96'] || author?.avatar_urls?.['48'] || author?.avatar_urls?.['24'] || null;
  if (!raw || typeof raw !== 'string') return null;
  if (raw.includes('gravatar.com/avatar/')) {
    return raw.replace(/([?&])s=\d+/, '$1s=192');
  }
  return raw;
};

type ArticleDetailScreenProps = {
  route?: { params?: { article?: Post; slug?: string; id?: number | string } };
  navigation: any;
};

const ArticleDetailScreen = ({ route, navigation }: ArticleDetailScreenProps) => {
  // Supporte à la fois la navigation interne ({ article }) et les deep links ({ slug } ou { id })
  const routeArticle = route?.params?.article;
  const routeSlug = route?.params?.slug;
  const routeId = route?.params?.id;

  const [fetchedArticle, setFetchedArticle] = useState<Post | null>(null);
  const [articleFetching, setArticleFetching] = useState<boolean>(
    !routeArticle && Boolean(routeSlug || routeId)
  );
  const [articleFetchError, setArticleFetchError] = useState<string | null>(null);

  const article = routeArticle || fetchedArticle || undefined;

  const loadDeepLinkedArticle = async () => {
    if (routeArticle || (!routeSlug && !routeId)) return;
    setArticleFetching(true);
    setArticleFetchError(null);
    try {
      let loaded: Post | null = null;
      if (routeSlug) {
        loaded = await getPostBySlug(routeSlug);
      } else if (routeId !== undefined) {
        const numericId = Number(routeId);
        if (!Number.isNaN(numericId) && numericId > 0) {
          loaded = await getArticle(numericId, true);
        }
      }
      if (loaded) {
        setFetchedArticle(loaded);
      } else {
        setArticleFetchError("Cet article est introuvable ou n'est plus disponible.");
      }
    } catch {
      setArticleFetchError("Impossible de charger l'article. Vérifiez votre connexion internet.");
    } finally {
      setArticleFetching(false);
    }
  };

  useEffect(() => {
    if (!routeArticle && (routeSlug || routeId)) {
      loadDeepLinkedArticle();
    }
  }, [routeArticle, routeSlug, routeId]);

  const [isSaved, setIsSaved] = useState(false);
  const [authorPostCount, setAuthorPostCount] = useState<number | null>(null);
  const [authorAvatarUrl, setAuthorAvatarUrl] = useState<string | null>(() => {
    const embAuthor = article?._embedded?.author?.[0];
    if (!embAuthor) return null;
    if (embAuthor.id && authorAvatarCache.has(embAuthor.id)) {
      return authorAvatarCache.get(embAuthor.id) ?? null;
    }
    return getSafeGravatarUrl(embAuthor);
  });
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [showReclamationModal, setShowReclamationModal] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [inReadAds, setInReadAds] = useState<any[]>([]);
  const [hasSubscriptionAccess, setHasSubscriptionAccess] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(false);
  const scrollViewRef = useRef<any>(null);
  const navigationHook = useNavigation<StackNavigationProp<RootStackParamList>>();

  const isPremium = isPremiumArticle(article);

  useEffect(() => {
    let active = true;
    const checkSubscriptionAccess = async () => {
      if (!isPremium) {
        if (active) {
          setHasSubscriptionAccess(true);
          setCheckingAccess(false);
        }
        return;
      }

      if (active) setCheckingAccess(true);
      try {
        const profile = await profileService.getCurrentProfile();
        if (!active) return;
        const signedIn = Boolean(profile && (profile.id || profile.email));
        const subActive = profile?.subscription?.status === 'active';
        setIsSignedIn(signedIn);
        setHasSubscriptionAccess(subActive);
      } catch {
        if (active) {
          setIsSignedIn(false);
          setHasSubscriptionAccess(false);
        }
      } finally {
        if (active) setCheckingAccess(false);
      }
    };

    checkSubscriptionAccess();
    const unsubscribe = navigation.addListener('focus', checkSubscriptionAccess);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [isPremium, article?.id, navigation]);

  // Hook pour mapper les IDs de catégories et tags vers les noms
  const {
    getCategoryName,
    getTagName,
    getCategoryDetails,
    getTagDetails,
    loading: taxonomyLoading,
  } = useTaxonomyMapping();

  const insets = useSafeAreaInsets();
  const topButtonOffset = insets.top > 0 ? insets.top + 6 : (Platform.OS === 'ios' ? 44 : 36);

  // Récupérer le vrai avatar de l'auteur via /users/{id} (évite le bug Metronet mpp_avatar qui renvoie l'image de l'article dans _embedded)
  const fetchVerifiedAuthorAvatar = async (embAuthor: any) => {
    const authorId = embAuthor?.id;
    const fallbackGravatar = getSafeGravatarUrl(embAuthor);
    setAvatarLoadError(false);

    if (!authorId) {
      setAuthorAvatarUrl(fallbackGravatar);
      return;
    }

    if (authorAvatarCache.has(authorId)) {
      setAuthorAvatarUrl(authorAvatarCache.get(authorId) ?? fallbackGravatar);
      return;
    }

    // Affichage immédiat du Gravatar pendant la vérification d'une éventuelle photo locale WordPress
    setAuthorAvatarUrl(fallbackGravatar);

    try {
      const response = await api.get(`users/${authorId}`, {
        params: { _fields: 'id,mpp_avatar,avatar_urls' },
        timeout: 8000,
      });
      const userData = response.data;
      const verifiedMpp =
        userData?.mpp_avatar?.['300'] ||
        userData?.mpp_avatar?.['150'] ||
        userData?.mpp_avatar?.full ||
        null;
      const verifiedAvatar = verifiedMpp || getSafeGravatarUrl(userData) || fallbackGravatar;
      authorAvatarCache.set(authorId, verifiedAvatar);
      setAuthorAvatarUrl(verifiedAvatar);
    } catch {
      // En cas d'échec réseau, on conserve le Gravatar fiable déjà affiché
    }
  };

  // Fonction pour récupérer le nombre d'articles de l'auteur
  const fetchAuthorPostCount = async (authorId: number) => {
    if (!article) return;
    try {
      if (article._embedded?.author?.[0]?.dmks_post_count) {
        setAuthorPostCount(article._embedded.author[0].dmks_post_count);
        return;
      }

      let retries = 0;
      const maxRetries = 2;
      const baseDelay = 1000;

      while (retries < maxRetries) {
        let timeoutId: any;
        try {
          const controller = new AbortController();
          timeoutId = setTimeout(() => controller.abort(), 8000);

          const response = await api.get(`posts`, {
            params: {
              author: authorId,
              per_page: 1,
              _fields: 'id',
            },
            timeout: 8000,
            signal: controller.signal,
          });

          clearTimeout(timeoutId);

          const totalPosts = response.headers['x-wp-total'];
          const count = parseInt(totalPosts, 10);
          if (!isNaN(count)) {
            setAuthorPostCount(count);
          }
          return;
        } catch (error: any) {
          if (timeoutId) clearTimeout(timeoutId);
          retries++;
          // Log discret sans console.error pour ne pas afficher de toast LogBox rouge
          if (__DEV__) {
            console.log(`[AuthorCount] Tentative ${retries} non aboutie:`, error?.message || error);
          }

          if (retries >= maxRetries) {
            setAuthorPostCount(null);
          } else {
            await new Promise((resolve) => setTimeout(resolve, baseDelay));
          }
        }
      }
    } catch {
      setAuthorPostCount(null);
    }
  };

  // Fonction pour charger les pubs
  const loadAds = async () => {
    try {
      const adsData = await getAds();
      const filteredAds = adsData.filter(
        (ad: any) => ad.app_ad_zone && ad.app_ad_zone.includes(IN_READ_AD_ZONE_ID)
      );
      setInReadAds(filteredAds);
    } catch (error) {
      console.error('Erreur chargement des pubs:', error);
    }
  };

  // Fonction pour vérifier si l'article est sauvegardé
  const checkIfArticleIsSaved = async () => {
    if (!article?.id) return;
    const saved = await savedArticlesService.isArticleSaved(article.id.toString());
    setIsSaved(saved);
  };

  // Fonction pour incrémenter les articles lus
  const incrementArticlesRead = async () => {
    try {
      const { profileService } = await import('../services/profileService');
      const currentProfile = await profileService.getCurrentProfile();
      if (currentProfile && currentProfile.profile_data) {
        const profileStats = currentProfile.profile_data.stats || {};
        const newArticlesRead = (profileStats.articles_read || 0) + 1;

        await profileService.updatePreferences({
          stats: {
            ...profileStats,
            articles_read: newArticlesRead,
          },
        });

        console.log(`📈 Articles lus: ${newArticlesRead}`);
      }
    } catch (error) {
      console.error('❌ Erreur incrément articles lus:', error);
    }
  };

  useEffect(() => {
    if (!article) return;

    analyticsService.trackArticleView(
      article.id.toString(),
      article.title?.rendered || '',
      // 'article_detail'
    );

    if (article._embedded?.author?.[0]) {
      fetchVerifiedAuthorAvatar(article._embedded.author[0]);
      if (article._embedded.author[0].id) {
        fetchAuthorPostCount(article._embedded.author[0].id);
      }
    }

    loadAds();
    checkIfArticleIsSaved();
    incrementArticlesRead();
    readingHistoryService.recordReading(article);
  }, [article, navigation]);

  const toggleSave = async () => {
    if (!article) return;
    setIsLoading(true);
    if (isSaved) {
      await savedArticlesService.unsaveArticle(article.id.toString());
      setIsSaved(false);
    } else {
      await savedArticlesService.saveArticle(article);
      setIsSaved(true);
    }
    setIsLoading(false);
  };

  const handleShare = async () => {
    if (!article) return;
    try {
      const shareMessage = getShareMessage(article.title?.rendered || '', article.link);

      await Share.share({
        message: shareMessage,
      });
    } catch (error) {
      console.error('Error sharing:', error);
    }
  };

  const formatDate = (dateString?: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleDateString('fr-FR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  // Extraire les termes (catégories & tags) embarqués directement dans _embedded['wp:term'] pour affichage instantané
  const embeddedTerms: Array<{ id?: number; taxonomy?: string; slug?: string; name?: string }> =
    Array.isArray(article?._embedded?.['wp:term'])
      ? (article._embedded['wp:term'] as any[]).flat().filter(Boolean)
      : [];

  const resolveCategoryName = (categoryId: number): string => {
    const embeddedMatch = embeddedTerms.find(
      (term) => term?.taxonomy === 'category' && term?.id === categoryId && term?.name
    );
    if (embeddedMatch?.name) {
      return decodeHtmlEntities(embeddedMatch.name);
    }
    const mapped = getCategoryName(categoryId);
    if (mapped) {
      return mapped;
    }
    const firstEmbeddedCategory = embeddedTerms.find(
      (term) => term?.taxonomy === 'category' && term?.name
    );
    if (firstEmbeddedCategory?.name) {
      return decodeHtmlEntities(firstEmbeddedCategory.name);
    }
    return '';
  };

  const resolveTagName = (tagId: number): string => {
    const embeddedMatch = embeddedTerms.find(
      (term) => term?.taxonomy === 'post_tag' && term?.id === tagId && term?.name
    );
    if (embeddedMatch?.name) {
      return decodeHtmlEntities(embeddedMatch.name);
    }
    return getTagName(tagId);
  };

  const handleCategoryPress = (categoryId: number) => {
    const categoryDetails = getCategoryDetails(categoryId);
    const resolvedName = resolveCategoryName(categoryId) || categoryDetails?.name || 'Actualité';
    navigationHook.navigate('CategoryArticles', {
      categoryId,
      categoryName: decodeHtmlEntities(resolvedName),
    });
  };

  const goBack = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigationHook.navigate('Main');
    }
  };

  const scrollToComments = () => {
    scrollViewRef.current?.scrollToEnd({ animated: true });
  };

  // Écran de chargement pour un article ouvert par deep link (slug ou id)
  if (articleFetching) {
    return (
      <View style={[styles.container, styles.emptyStateContainer]}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={[styles.emptyText, { marginTop: 14 }]}>Chargement de l'article...</Text>
      </View>
    );
  }

  // Écran de repli si aucun article n'est transmis ou introuvable
  if (!article) {
    return (
      <View style={[styles.container, styles.emptyStateContainer]}>
        <Text style={[styles.emptyText, { textAlign: 'center', paddingHorizontal: 28 }]}>
          {articleFetchError || 'Aucun article sélectionné.'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {(routeSlug || routeId) && (
            <TouchableOpacity
              style={styles.deepLinkActionButton}
              onPress={loadDeepLinkedArticle}
              activeOpacity={0.7}
            >
              <Text style={styles.deepLinkActionButtonText}>Réessayer</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.deepLinkActionButton, { backgroundColor: Colors.text }]}
            onPress={goBack}
            activeOpacity={0.7}
          >
            <Text style={styles.deepLinkActionButtonText}>Accueil</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const hasFeaturedImage = !!(
    article.dmks_featured_image?.src ||
    article._embedded?.['wp:featuredmedia']?.[0]?.source_url
  );
  const isLocked = isPremium && !hasSubscriptionAccess;
  const articleHtml = isLocked
    ? truncateArticleHtml(article.content?.rendered || '', 2)
    : article.content?.rendered || '';

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {/* Barre d'actions flottante intégrée directement sur la photo */}
      <View style={[styles.floatingHeader, { top: topButtonOffset }]}>
        <TouchableOpacity
          style={styles.floatingButton}
          onPress={goBack}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>

        <View style={styles.floatingHeaderActions}>
          {allowComments && (
            <TouchableOpacity
              style={styles.floatingButton}
              onPress={scrollToComments}
              activeOpacity={0.7}
            >
              <Ionicons name="chatbubble-outline" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.floatingButton}
            onPress={handleShare}
            activeOpacity={0.7}
          >
            <Ionicons name="share-social-outline" size={20} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.floatingButton}
            onPress={toggleSave}
            disabled={isLoading}
            activeOpacity={0.7}
          >
            <Ionicons
              name={isSaved ? 'bookmark' : 'bookmark-outline'}
              size={20}
              color={isSaved ? Colors.primary : '#FFFFFF'}
            />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        ref={scrollViewRef}
        contentInsetAdjustmentBehavior="never"
      >
        {/* Image principale (démarre directement au sommet de l'écran) */}
        <View style={styles.imageWrapper}>
          {hasFeaturedImage ? (
            <AppImage
              source={{
                uri:
                  article.dmks_featured_image?.src ||
                  article._embedded?.['wp:featuredmedia']?.[0]?.source_url,
              }}
              style={styles.featuredImage}
              resizeMode="cover"
              fallbackIcon="newspaper-outline"
            />
          ) : (
            <View style={styles.featuredImagePlaceholder}>
              <Image
                source={require('../../assets/logo.png')}
                style={styles.placeholderLogo}
                resizeMode="contain"
              />
            </View>
          )}
          {/* Léger voile sombre en haut pour garantir un contraste optimal des boutons blancs */}
          <View style={styles.imageTopOverlay} />
        </View>

        <View style={styles.content}>
          {/* Badge Abonnés + Catégorie */}
          <View style={styles.categoryRow}>
            {isPremium && (
              <View style={styles.premiumBadge}>
                <Ionicons name="lock-closed" size={11} color="#FFFFFF" />
                <Text style={styles.premiumBadgeText}>ABONNÉS</Text>
              </View>
            )}
            {article.categories && article.categories.length > 0 && (
              <TouchableOpacity
                onPress={() => handleCategoryPress(article.categories![0])}
                style={styles.categoryContainer}
              >
                <Text style={styles.category}>
                  {resolveCategoryName(article.categories[0]) || 'Actualité'}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <Text
            style={styles.title}
            textBreakStrategy="simple"
            selectable={false}
          >
            {decodeHtmlEntities(article.title?.rendered || '')}
          </Text>

          <View style={styles.meta}>
            <View style={styles.metaItem}>
              <Ionicons name="calendar-outline" size={16} color={Colors.textSecondary} />
              <Text style={styles.metaText}>{formatDate(article.date)}</Text>
            </View>
          </View>

          <View style={styles.divider} />

          {/* Pub avant le contenu (masquée tant que verrouillé) */}
          {!isLocked && inReadAds.length > 0 && (
            <View style={styles.inContentAd}>
              <InlineAdBanner
                ad={inReadAds.length > 1 ? inReadAds[1] : inReadAds[0]}
                zone="in-read"
              />
            </View>
          )}

          {/* Contenu HTML */}
          <RenderHtml
            contentWidth={ARTICLE_CONTENT_WIDTH}
            computeEmbeddedMaxWidth={computeHtmlEmbeddedMaxWidth}
            source={{ html: articleHtml }}
            domVisitors={HTML_DOM_VISITORS}
            defaultTextProps={HTML_DEFAULT_TEXT_PROPS}
            baseStyle={HTML_BASE_STYLE}
            tagsStyles={HTML_TAGS_STYLES}
            classesStyles={HTML_CLASSES_STYLES}
          />

          {/* Mur payant (Android : S'abonner + Se connecter ; iOS : Mode Reader sans prix ni lien d'achat) */}
          {isLocked && (
            <View style={styles.paywallCard}>
              <View style={styles.paywallIconCircle}>
                <Ionicons name="lock-closed" size={24} color={Colors.primary} />
              </View>
              <Text style={styles.paywallTitle}>Cet article est réservé aux abonnés</Text>
              {checkingAccess ? (
                <ActivityIndicator size="small" color={Colors.primary} style={{ marginTop: 12 }} />
              ) : Platform.OS === 'ios' ? (
                <>
                  <Text style={styles.paywallDescription}>
                    {isSignedIn
                      ? "Votre compte ne dispose pas encore d'un abonnement actif. Si vous êtes abonné, vérifiez que vous êtes connecté avec la même adresse e-mail."
                      : "Connectez-vous avec votre compte abonné Femme d'Afrique pour lire l'intégralité de cet article."}
                  </Text>
                  {!isSignedIn && (
                    <TouchableOpacity
                      style={styles.paywallPrimaryBtn}
                      activeOpacity={0.85}
                      onPress={() => navigationHook.navigate('AuthScreen' as any)}
                    >
                      <Text style={styles.paywallPrimaryBtnText}>Se connecter</Text>
                    </TouchableOpacity>
                  )}
                </>
              ) : (
                <>
                  <Text style={styles.paywallDescription}>
                    Soutenez une presse africaine indépendante et accédez à l'intégralité de nos articles Espace Tendresse, enquêtes et grands entretiens.
                  </Text>
                  <TouchableOpacity
                    style={styles.paywallPrimaryBtn}
                    activeOpacity={0.85}
                    onPress={() => navigationHook.navigate('Abonnement' as any)}
                  >
                    <Text style={styles.paywallPrimaryBtnText}>S'abonner</Text>
                  </TouchableOpacity>
                  {!isSignedIn && (
                    <TouchableOpacity
                      style={styles.paywallSecondaryBtn}
                      activeOpacity={0.8}
                      onPress={() => navigationHook.navigate('AuthScreen' as any)}
                    >
                      <Text style={styles.paywallSecondaryBtnText}>J'ai déjà un compte</Text>
                    </TouchableOpacity>
                  )}
                </>
              )}
            </View>
          )}
        </View>

        {/* Bloc Informations Auteur */}
        {!isLocked && (
        <View>
          {article._embedded?.author?.[0] && (
            <>
              <View style={styles.postArticleInfo}>
                <View style={styles.authorBox}>
                  {authorAvatarUrl && !avatarLoadError ? (
                    <Image
                      source={{ uri: authorAvatarUrl }}
                      style={styles.authorAvatar}
                      resizeMode="cover"
                      onError={() => setAvatarLoadError(true)}
                    />
                  ) : (
                    <View style={[styles.authorAvatar, styles.authorAvatarFallback]}>
                      <Text style={styles.authorAvatarInitials}>
                        {getAuthorInitials(article._embedded.author[0].name)}
                      </Text>
                    </View>
                  )}
                  <View style={styles.authorInfo}>
                    <Text>Par </Text>
                    <Text style={styles.authorName}>
                      {article._embedded.author[0].name}
                    </Text>
                    {article._embedded.author[0].description ? (
                      <Text style={styles.authorDescription}>
                        {article._embedded.author[0].description}
                      </Text>
                    ) : null}
                    <Text style={styles.milestone}>
                      {authorPostCount !== null
                        ? `${authorPostCount} article${authorPostCount > 1 ? 's' : ''}`
                        : 'Non disponible'}
                    </Text>
                  </View>
                </View>
              </View>
              <TouchableOpacity
                style={styles.disclaimer}
                onPress={() => setShowReclamationModal(true)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Signaler une réclamation concernant cet article"
              >
                <Text style={styles.disclaimerText}>
                  Vous avez des réclamations ? Veuillez les signaler{' '}
                  <Text style={styles.disclaimerLink}>ici</Text>.
                </Text>
              </TouchableOpacity>
            </>
          )}
        </View>
        )}

        {/* Pub après le contenu */}
        {!isLocked && inReadAds.length > 0 && (
          <View style={styles.afterContentAd}>
            <InlineAdBanner
              ad={inReadAds.length > 1 ? inReadAds[1] : inReadAds[0]}
            />
          </View>
        )}

        {/* Mots-clés */}
        {!isLocked && article.tags && article.tags.length > 0 && (
          <View style={styles.keywordsSection}>
            <Text style={styles.keywordsTitle}>Mots-clés</Text>
            <View style={styles.keywordsContainer}>
              {article.tags.map((tagId: number, index: number) => {
                if (tagId === 184 || tagId === PREMIUM_TAG_ID) return null;
                const tagLabel = resolveTagName(tagId);
                if (!tagLabel || tagLabel.toLowerCase() === 'premium') return null;
                return (
                  <View key={index} style={styles.keywordTag}>
                    <Text style={styles.keywordText}>{tagLabel}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* Section Commentaires */}
        {!isLocked && allowComments && (
          <View style={styles.commentsSection}>
            <Text style={styles.commentsTitle}>Commentaires</Text>
            <CommentsSection postId={article.id} />
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      <ReclamationModal
        visible={showReclamationModal}
        onClose={() => setShowReclamationModal(false)}
        articleUrl={article.link}
        articleTitle={decodeHtmlEntities(article.title?.rendered || '')}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  emptyStateContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: Colors.text,
    marginBottom: 16,
  },
  deepLinkActionButton: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 24,
  },
  deepLinkActionButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  floatingHeader: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 100,
    elevation: 10,
  },
  floatingButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  floatingHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  imageWrapper: {
    position: 'relative',
    width: width,
    height: width * 0.65,
    backgroundColor: Colors.backgroundLight,
  },
  featuredImage: {
    width: width,
    height: width * 0.65,
  },
  featuredImagePlaceholder: {
    width: width,
    height: width * 0.65,
    backgroundColor: Colors.backgroundLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageTopOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 90,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
  },
  postArticleInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 20,
  },
  authorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    borderRadius: 20,
    padding: 12,
  },
  authorAvatar: {
    width: width * 0.23,
    height: width * 0.23,
    borderRadius: (width * 0.23) / 2,
    borderColor: Colors.textSecondary,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  authorAvatarFallback: {
    backgroundColor: '#F4F1EB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  authorAvatarInitials: {
    fontSize: 24,
    fontWeight: '700',
    color: Colors.primary,
  },
  authorName: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.text,
    lineHeight: 24,
  },
  authorInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  authorDescription: {
    fontSize: 14,
    color: Colors.textSecondary,
  },
  milestone: {
    fontSize: 14,
    color: Colors.textSecondary,
    marginTop: 8,
    fontWeight: '600',
  },
  disclaimer: {
    marginTop: 28,
    paddingHorizontal: 20,
    paddingVertical: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  disclaimerText: {
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  disclaimerLink: {
    color: Colors.primary,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  placeholderLogo: {
    width: width * 0.23,
    height: width * 0.23,
    opacity: 0.3,
  },
  content: {
    padding: 20,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: Colors.text,
    lineHeight: 34,
    marginBottom: 16,
    includeFontPadding: false,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 16,
  },
  metaText: {
    fontSize: 14,
    color: Colors.textSecondary,
    marginLeft: 6,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginBottom: 12,
  },
  commentsSection: {
    marginTop: 32,
    marginBottom: 32,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  commentsTitle: {
    fontSize: 20,
    paddingHorizontal: 20,
    fontWeight: '600',
    color: Colors.text,
    marginBottom: 16,
  },
  inContentAd: {
    marginHorizontal: -20,
    marginBottom: 16,
  },
  afterContentAd: {
    marginHorizontal: 20,
    marginVertical: 20,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 8,
  },
  premiumBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.primary,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  premiumBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  category: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  categoryContainer: {
    alignSelf: 'flex-start',
  },
  paywallCard: {
    marginTop: 20,
    marginBottom: 16,
    padding: 24,
    borderRadius: 16,
    backgroundColor: Colors.primary + '0D',
    borderWidth: 1,
    borderColor: Colors.primary + '35',
    alignItems: 'center',
  },
  paywallIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.primary + '1A',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  paywallTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.text,
    textAlign: 'center',
    marginBottom: 10,
  },
  paywallDescription: {
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 20,
  },
  paywallPrimaryBtn: {
    backgroundColor: Colors.primary,
    paddingVertical: 13,
    paddingHorizontal: 28,
    borderRadius: 999,
    width: '100%',
    alignItems: 'center',
  },
  paywallPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  paywallSecondaryBtn: {
    marginTop: 10,
    paddingVertical: 11,
    paddingHorizontal: 24,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    width: '100%',
    alignItems: 'center',
    backgroundColor: Colors.backgroundLight,
  },
  paywallSecondaryBtnText: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  keywordsSection: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: Colors.backgroundLight,
    marginVertical: 16,
  },
  keywordsTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: 12,
  },
  keywordsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  keywordTag: {
    backgroundColor: Colors.primary + '20',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.primary + '40',
  },
  keywordText: {
    fontSize: 12,
    color: Colors.primary,
    fontWeight: '500',
  },
});

export default ArticleDetailScreen;