// src/components/InlineAdBanner.tsx
import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Image,
    StyleSheet,
    TouchableOpacity,
    Linking,
    Platform,
    FlatList,
    Dimensions,
    NativeSyntheticEvent,
    NativeScrollEvent,
} from 'react-native';
import {
    trackWordPressAdClick,
    trackWordPressAdImpression,
} from '../services/adTrackingService';
import { Colors } from '../theme/colors';
import { decodeHtmlEntities } from '../utils/textUtils';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export interface AppAd {
    id: number;
    title: { rendered: string };
    link?: string;
    date?: string;
    menu_order?: number;
    acf?: {
        titre?: string;
        url_universelle?: string;
        url_ios?: string;
        url_android?: string;
        lien_externe?: string;
        lien_interne?: string;
        date_fin?: string | null;
    };
    better_featured_image?: {
        source_url: string;
    };
    dmks_featured_image?: {
        src: string;
        sizes?: {
            large?: { url: string };
            medium_large?: { url: string };
        };
    };
    _embedded?: {
        'wp:featuredmedia'?: Array<{
            source_url?: string;
        }>;
    };
}

interface InlineAdBannerProps {
    ad: AppAd;
    zone?: string;
    isActive?: boolean;
    onPress?: () => void;
}

const getAdImageUrl = (ad: AppAd): string | null => {
    return (
        ad.better_featured_image?.source_url ||
        ad.dmks_featured_image?.src ||
        ad.dmks_featured_image?.sizes?.large?.url ||
        ad._embedded?.['wp:featuredmedia']?.[0]?.source_url ||
        null
    );
};

const resolveMobileAdUrl = (ad: AppAd): string | null => {
    const acf = ad.acf;
    if (!acf) return null;

    const universal =
        acf.url_universelle?.trim() ||
        acf.lien_externe?.trim() ||
        acf.lien_interne?.trim() ||
        null;
    const iosUrl = acf.url_ios?.trim() || null;
    const androidUrl = acf.url_android?.trim() || null;

    if (Platform.OS === 'ios') {
        const chosen = iosUrl || universal;
        // Ne jamais rediriger un utilisateur iOS vers le Google Play Store
        if (chosen && /play\.google\.com/i.test(chosen)) {
            return iosUrl || null;
        }
        return chosen;
    }

    if (Platform.OS === 'android') {
        const chosen = androidUrl || universal;
        // Ne jamais rediriger un utilisateur Android vers l'Apple App Store
        if (chosen && /apps\.apple\.com/i.test(chosen)) {
            return androidUrl || null;
        }
        return chosen;
    }

    return universal;
};

export const InlineAdBanner: React.FC<InlineAdBannerProps> = ({
    ad,
    zone = 'inline',
    isActive = true,
    onPress,
}) => {
    const [aspectRatio, setAspectRatio] = useState(3);
    const [imageLoaded, setImageLoaded] = useState(false);

    const imageUrl = getAdImageUrl(ad);
    const adTitle = decodeHtmlEntities(ad.title?.rendered || ad.acf?.titre || 'Publicité');

    // Calculer le ratio réel de l'image pour éviter tout rognage
    useEffect(() => {
        if (imageUrl) {
            Image.getSize(
                imageUrl,
                (width, height) => {
                    if (height > 0) {
                        setAspectRatio(width / height);
                    }
                },
                (error) => {
                    console.log('Erreur chargement dimensions image pub:', error);
                }
            );
        }
    }, [imageUrl]);

    useEffect(() => {
        if (imageLoaded && isActive) {
            trackWordPressAdImpression(ad.id, adTitle, zone);
        }
    }, [imageLoaded, isActive, ad.id, adTitle, zone]);

    const clickLink = resolveMobileAdUrl(ad);

    const handlePress = async () => {
        if (onPress) {
            trackWordPressAdClick(ad.id, adTitle, zone, clickLink);
            onPress();
            return;
        }

        if (clickLink) {
            const targetUrl = clickLink.startsWith('/')
                ? `https://www.femmedafrique.net${clickLink}`
                : clickLink;
            trackWordPressAdClick(ad.id, adTitle, zone, targetUrl);
            try {
                const supported = await Linking.canOpenURL(targetUrl);
                if (supported) {
                    await Linking.openURL(targetUrl);
                }
            } catch (error) {
                console.error('Erreur ouverture lien pub:', error);
            }
        }
    };

    if (!imageUrl) return null;

    return (
        <TouchableOpacity
            style={styles.container}
            activeOpacity={clickLink || onPress ? 0.9 : 1}
            disabled={!clickLink && !onPress}
            onPress={handlePress}
        >
            <Image
                source={{ uri: imageUrl }}
                style={[styles.image, { aspectRatio }]}
                resizeMode="contain"
                onLoad={() => setImageLoaded(true)}
            />
        </TouchableOpacity>
    );
};

interface InlineAdCarouselProps {
    ads: AppAd[];
    zone?: string;
    intervalMs?: number;
}

export const InlineAdCarousel: React.FC<InlineAdCarouselProps> = ({
    ads,
    zone = 'inline',
    intervalMs = 6000,
}) => {
    const validAds = ads.filter((ad) => Boolean(getAdImageUrl(ad)));
    const [activeIndex, setActiveIndex] = useState(0);
    const [isDragging, setIsDragging] = useState(false);
    const listRef = useRef<FlatList<AppAd>>(null);
    const count = validAds.length;

    useEffect(() => {
        setActiveIndex(0);
    }, [count]);

    useEffect(() => {
        if (count < 2 || isDragging) return;
        const timer = setInterval(() => {
            setActiveIndex((prev) => {
                const next = (prev + 1) % count;
                listRef.current?.scrollToIndex({ index: next, animated: true });
                return next;
            });
        }, intervalMs);
        return () => clearInterval(timer);
    }, [count, intervalMs, isDragging]);

    if (count === 0) return null;

    if (count === 1) {
        return <InlineAdBanner ad={validAds[0]} zone={zone} isActive />;
    }

    const handleMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        const offsetX = e.nativeEvent.contentOffset.x;
        const nextIndex = Math.round(offsetX / SCREEN_WIDTH);
        if (nextIndex >= 0 && nextIndex < count) {
            setActiveIndex(nextIndex);
        }
        setIsDragging(false);
    };

    const goToSlide = (index: number) => {
        setActiveIndex(index);
        listRef.current?.scrollToIndex({ index, animated: true });
    };

    return (
        <View style={styles.carouselWrapper}>
            <FlatList
                ref={listRef}
                data={validAds}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                keyExtractor={(item) => `ad_slide_${item.id}`}
                onScrollBeginDrag={() => setIsDragging(true)}
                onMomentumScrollEnd={handleMomentumEnd}
                getItemLayout={(_, index) => ({
                    length: SCREEN_WIDTH,
                    offset: SCREEN_WIDTH * index,
                    index,
                })}
                renderItem={({ item, index }) => (
                    <View style={styles.slide}>
                        <InlineAdBanner
                            ad={item}
                            zone={zone}
                            isActive={index === activeIndex}
                        />
                    </View>
                )}
            />
            <View style={styles.dotsContainer}>
                {validAds.map((ad, idx) => (
                    <TouchableOpacity
                        key={`ad_dot_${ad.id}`}
                        activeOpacity={0.8}
                        onPress={() => goToSlide(idx)}
                        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                        style={[
                            styles.dot,
                            idx === activeIndex ? styles.dotActive : styles.dotInactive,
                        ]}
                    />
                ))}
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    carouselWrapper: {
        width: '100%',
    },
    slide: {
        width: SCREEN_WIDTH,
    },
    container: {
        marginHorizontal: 16,
        marginVertical: 12,
        borderRadius: 12,
        overflow: 'hidden',
        backgroundColor: '#f0f0f0',
        ...Platform.select({
            ios: {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.1,
                shadowRadius: 6,
            },
            android: {
                elevation: 3,
            },
        }),
    },
    image: {
        width: '100%',
        height: undefined,
    },
    dotsContainer: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 6,
        marginTop: -2,
        marginBottom: 8,
    },
    dot: {
        height: 6,
        borderRadius: 3,
    },
    dotActive: {
        width: 18,
        backgroundColor: Colors.primary,
    },
    dotInactive: {
        width: 6,
        backgroundColor: '#D1D5DB',
    },
});

export default InlineAdBanner;
