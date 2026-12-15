// src/components/InlineAdBanner.tsx
import React, { useState, useEffect } from 'react';
import {
    Image,
    StyleSheet,
    TouchableOpacity,
    Linking,
    Platform,
} from 'react-native';
import {
    trackWordPressAdClick,
    trackWordPressAdImpression,
} from '../services/adTrackingService';
import { decodeHtmlEntities } from '../utils/textUtils';

export interface AppAd {
    id: number;
    title: { rendered: string };
    link?: string;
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
    onPress?: () => void;
}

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
    onPress,
}) => {
    const [aspectRatio, setAspectRatio] = useState(3);

    const getImageUrl = (): string | null => {
        return (
            ad.better_featured_image?.source_url ||
            ad.dmks_featured_image?.src ||
            ad.dmks_featured_image?.sizes?.large?.url ||
            ad._embedded?.['wp:featuredmedia']?.[0]?.source_url ||
            null
        );
    };

    const imageUrl = getImageUrl();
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

    const clickLink = resolveMobileAdUrl(ad);

    const handleImageLoad = () => {
        trackWordPressAdImpression(ad.id, adTitle, zone);
    };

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
                onLoad={handleImageLoad}
            />
        </TouchableOpacity>
    );
};

const styles = StyleSheet.create({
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
});

export default InlineAdBanner;
