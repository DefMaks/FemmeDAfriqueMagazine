// src/services/adTrackingService.ts
import { Platform } from 'react-native';
import { analyticsService } from './analytics.simple';

const FAM_AD_TRACKING_BASE = 'https://www.femmedafrique.net/wp-json/fam/v1/ads';
const trackedSessionImpressions = new Set<string>();

const getCurrentPlatform = (): 'ios' | 'android' | 'web' => {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  return 'web';
};

/**
 * Enregistre une impression publicitaire (1 fois par annonce/zone par session)
 * vers WordPress (compteur agrégé) + GA4 en parallèle.
 */
export const trackWordPressAdImpression = (
  adId: number,
  adTitle: string,
  zone: string = 'inline'
): void => {
  if (!adId) return;
  const dedupKey = `${adId}:${zone}`;
  if (trackedSessionImpressions.has(dedupKey)) return;
  trackedSessionImpressions.add(dedupKey);

  const platform = getCurrentPlatform();

  fetch(`${FAM_AD_TRACKING_BASE}/${adId}/impression`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ platform, zone }),
  }).catch(() => {});

  analyticsService
    .trackEvent('ad_impression', {
      ad_id: adId,
      ad_title: adTitle,
      ad_zone: zone,
      platform,
    })
    .catch(() => {});
};

/**
 * Enregistre un clic publicitaire vers WordPress (compteur agrégé) + GA4 en parallèle.
 */
export const trackWordPressAdClick = (
  adId: number,
  adTitle: string,
  zone: string = 'inline',
  targetUrl?: string | null
): void => {
  if (!adId) return;
  const platform = getCurrentPlatform();

  fetch(`${FAM_AD_TRACKING_BASE}/${adId}/click`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ platform, zone }),
  }).catch(() => {});

  analyticsService
    .trackEvent('ad_click', {
      ad_id: adId,
      ad_title: adTitle,
      ad_zone: zone,
      platform,
      ...(targetUrl ? { target_url: targetUrl } : {}),
    })
    .catch(() => {});
};
