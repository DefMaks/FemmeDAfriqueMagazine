// src/services/magazinePdfService.ts
import { Alert, Linking, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { api, getMagazines, getMedia } from './api';
import { Magazine } from '../models/Magazine';
import { Colors } from '../theme/colors';

export interface OpenMagazinePdfParams {
  magazine?: Magazine | null;
  magazineId?: string | number;
  magazineTitle?: string;
}

interface ResolvedMagazinePdf {
  pdfUrl: string;
  filename: string;
  label: string;
}

const extractIssueNumber = (title?: string): number | null => {
  if (!title) return null;
  const match = title.match(/(?:N°|No\.?|#)\s*(\d+)/i);
  return match ? Number(match[1]) : null;
};

const fetchExpectedPdfSize = async (pdfUrl: string): Promise<number | null> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(pdfUrl, { method: 'HEAD', signal: controller.signal });
    const raw = res.headers.get('content-length');
    const size = raw ? Number(raw) : NaN;
    return Number.isFinite(size) && size > 0 ? size : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
};

export const resolveMagazinePdf = async ({
  magazine,
  magazineId,
  magazineTitle,
}: OpenMagazinePdfParams): Promise<ResolvedMagazinePdf> => {
  let resolvedMag: Magazine | null = magazine ?? null;

  if (!resolvedMag?.acf?.pdf && magazineId) {
    try {
      const res = await api.get(`mag/${magazineId}`);
      if (res.status >= 200 && res.status < 300 && res.data?.acf?.pdf) {
        resolvedMag = res.data as Magazine;
      }
    } catch {
      // Fallback via la liste des magazines ci-dessous
    }
  }

  if (!resolvedMag?.acf?.pdf) {
    const list: Magazine[] = await getMagazines(1, 30);
    if (Array.isArray(list)) {
      if (magazineId) {
        resolvedMag = list.find((m) => String(m.id) === String(magazineId)) || null;
      }
      if (!resolvedMag) {
        const issueNumber = extractIssueNumber(magazineTitle);
        if (issueNumber !== null) {
          resolvedMag = list.find((m) => Number(m.acf?.numero) === issueNumber) || null;
        }
      }
    }
  }

  if (!resolvedMag?.acf?.pdf) {
    throw new Error("Le fichier PDF n'est pas encore attaché à ce numéro.");
  }

  const media = await getMedia(Number(resolvedMag.acf.pdf));
  if (!media || !media.source_url) {
    throw new Error("L'URL du fichier PDF est introuvable.");
  }

  let pdfUrl = String(media.source_url);
  if (pdfUrl.startsWith('http://')) {
    pdfUrl = pdfUrl.replace('http://', 'https://');
  }

  const issueNum =
    resolvedMag.acf?.numero ||
    extractIssueNumber(magazineTitle) ||
    resolvedMag.id;
  const filename = `FAM_N${issueNum}.pdf`;
  const label = `FAM N°${issueNum}`;

  return { pdfUrl, filename, label };
};

const downloadVerifiedLocalPdf = async (
  pdfUrl: string,
  filename: string
): Promise<string> => {
  const baseDir = FileSystem.documentDirectory || FileSystem.cacheDirectory || '';
  const localUri = `${baseDir}${filename}`;
  const expectedSize = await fetchExpectedPdfSize(pdfUrl);

  const existingInfo = await FileSystem.getInfoAsync(localUri);
  if (existingInfo.exists) {
    const localSize = typeof existingInfo.size === 'number' ? existingInfo.size : 0;
    const isComplete =
      expectedSize !== null ? localSize === expectedSize : localSize > 50_000;

    if (isComplete) {
      return localUri;
    }

    // Supprimer tout fichier tronqué ou corrompu issu d'un téléchargement interrompu
    await FileSystem.deleteAsync(localUri, { idempotent: true });
  }

  const downloadResult = await FileSystem.downloadAsync(pdfUrl, localUri);
  if (!downloadResult || downloadResult.status !== 200) {
    await FileSystem.deleteAsync(localUri, { idempotent: true });
    throw new Error(
      `Téléchargement impossible (statut HTTP ${downloadResult?.status || 'inconnu'}).`
    );
  }

  const downloadedInfo = await FileSystem.getInfoAsync(localUri);
  const downloadedSize =
    downloadedInfo.exists && typeof downloadedInfo.size === 'number'
      ? downloadedInfo.size
      : 0;

  if (
    downloadedSize === 0 ||
    (expectedSize !== null && downloadedSize < expectedSize)
  ) {
    await FileSystem.deleteAsync(localUri, { idempotent: true });
    throw new Error(
      'Le téléchargement a été interrompu avant la fin. Utilisez « Télécharger dans Mes fichiers » pour un téléchargement stable en arrière-plan.'
    );
  }

  return localUri;
};

/**
 * iOS : lecture uniquement en mode navigateur intégré (aucun téléchargement sur l'appareil).
 * Android : choix direct entre le gestionnaire de téléchargements natif (Mes fichiers / Téléchargements)
 * ou l'ouverture dans un lecteur PDF après vérification stricte de la taille du fichier.
 */
export const openMagazinePdf = async (
  params: OpenMagazinePdfParams
): Promise<void> => {
  const { pdfUrl, filename, label } = await resolveMagazinePdf(params);

  if (Platform.OS === 'ios') {
    await WebBrowser.openBrowserAsync(pdfUrl, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
      dismissButtonStyle: 'close',
      controlsColor: Colors.primary,
    });
    return;
  }

  await new Promise<void>((resolve) => {
    Alert.alert(
      label,
      'Choisissez comment accéder à votre magazine PDF :',
      [
        {
          text: 'Télécharger dans Mes fichiers',
          onPress: async () => {
            try {
              await Linking.openURL(pdfUrl);
            } catch {
              Alert.alert(
                'Erreur',
                "Impossible d'ouvrir le téléchargement dans le navigateur."
              );
            } finally {
              resolve();
            }
          },
        },
        {
          text: 'Ouvrir dans un lecteur PDF',
          onPress: async () => {
            try {
              const localUri = await downloadVerifiedLocalPdf(pdfUrl, filename);
              await Sharing.shareAsync(localUri, {
                mimeType: 'application/pdf',
                dialogTitle: label,
              });
            } catch (err: any) {
              Alert.alert(
                'Téléchargement incomplet',
                err?.message || "Impossible d'ouvrir le fichier PDF."
              );
            } finally {
              resolve();
            }
          },
        },
        {
          text: 'Fermer',
          style: 'cancel',
          onPress: () => resolve(),
        },
      ],
      { cancelable: true, onDismiss: () => resolve() }
    );
  });
};
