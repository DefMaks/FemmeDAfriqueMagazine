// src/services/magazinePdfService.ts
import { Alert, Platform } from 'react-native';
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

const savePdfToAndroidFiles = async (
  localUri: string,
  filename: string,
  label: string
): Promise<void> => {
  const permissions =
    await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!permissions.granted) {
    return;
  }

  const baseName = filename.replace(/\.pdf$/i, '');
  const base64Content = await FileSystem.readAsStringAsync(localUri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const destUri = await FileSystem.StorageAccessFramework.createFileAsync(
    permissions.directoryUri,
    baseName,
    'application/pdf'
  );

  await FileSystem.writeAsStringAsync(destUri, base64Content, {
    encoding: FileSystem.EncodingType.Base64,
  });

  Alert.alert(
    'PDF enregistré',
    `${label} a été enregistré dans le dossier sélectionné (${filename}).`
  );
};

/**
 * iOS : lecture uniquement en mode navigateur intégré (aucun téléchargement sur l'appareil).
 * Android : téléchargement local + choix d'ouvrir ou d'enregistrer dans Mes fichiers / Téléchargements.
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

  const baseDir = FileSystem.documentDirectory || FileSystem.cacheDirectory || '';
  const localUri = `${baseDir}${filename}`;

  const existingInfo = await FileSystem.getInfoAsync(localUri);
  const alreadyCached =
    existingInfo.exists &&
    typeof existingInfo.size === 'number' &&
    existingInfo.size > 0;

  if (!alreadyCached) {
    const downloadResult = await FileSystem.downloadAsync(pdfUrl, localUri);
    if (!downloadResult || downloadResult.status !== 200) {
      throw new Error(
        `Téléchargement impossible (statut HTTP ${downloadResult?.status || 'inconnu'}).`
      );
    }
  }

  Alert.alert(
    label,
    'Votre magazine PDF est prêt. Que souhaitez-vous faire ?',
    [
      {
        text: 'Ouvrir le PDF',
        onPress: async () => {
          try {
            await Sharing.shareAsync(localUri, {
              mimeType: 'application/pdf',
              dialogTitle: label,
            });
          } catch {
            Alert.alert('Erreur', "Impossible d'ouvrir le fichier PDF.");
          }
        },
      },
      {
        text: 'Enregistrer dans Mes fichiers',
        onPress: async () => {
          try {
            await savePdfToAndroidFiles(localUri, filename, label);
          } catch {
            Alert.alert(
              'Erreur',
              "Impossible d'enregistrer le fichier dans le dossier choisi."
            );
          }
        },
      },
      { text: 'Fermer', style: 'cancel' },
    ]
  );
};
