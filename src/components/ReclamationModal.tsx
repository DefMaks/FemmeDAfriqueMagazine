import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../theme/colors';
import { profileService } from '../services/profileService';

const RECLAMATION_API_URL = 'https://www.femmedafrique.net/api/public/reclamation';

interface ReclamationModalProps {
  visible: boolean;
  onClose: () => void;
  articleUrl?: string;
  articleTitle?: string;
}

const normalizeArticleUrl = (url?: string): string => {
  if (!url) return '';
  return url.replace(/^https?:\/\/fam\.femmedafrique\.net/i, 'https://www.femmedafrique.net');
};

export const ReclamationModal: React.FC<ReclamationModalProps> = ({
  visible,
  onClose,
  articleUrl,
  articleTitle,
}) => {
  const [nom, setNom] = useState('');
  const [email, setEmail] = useState('');
  const [sujet, setSujet] = useState('');
  const [articleLink, setArticleLink] = useState(normalizeArticleUrl(articleUrl));
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!visible) return;

    setArticleLink(normalizeArticleUrl(articleUrl));

    profileService
      .getCurrentProfile()
      .then((profile) => {
        if (!profile) return;
        if (profile.username && !nom) setNom(profile.username);
        if (profile.email && !email) setEmail(profile.email);
      })
      .catch(() => {});
  }, [visible, articleUrl]);

  const resetForm = () => {
    setSujet('');
    setMessage('');
    setSent(false);
  };

  const handleClose = () => {
    if (sent) {
      resetForm();
    }
    onClose();
  };

  const handleSubmit = async () => {
    const trimmedNom = nom.trim();
    const trimmedEmail = email.trim();
    const trimmedSujet = sujet.trim();
    const trimmedMessage = message.trim();

    if (!trimmedNom) {
      Alert.alert('Champ requis', 'Veuillez indiquer votre nom complet.');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      Alert.alert('Adresse e-mail invalide', 'Veuillez saisir une adresse e-mail valide.');
      return;
    }
    if (!trimmedSujet) {
      Alert.alert('Champ requis', 'Veuillez préciser le sujet de votre réclamation.');
      return;
    }
    if (!trimmedMessage) {
      Alert.alert('Champ requis', 'Veuillez détailler votre réclamation.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(RECLAMATION_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          nom: trimmedNom,
          email: trimmedEmail,
          sujet: trimmedSujet,
          article: articleLink.trim() || null,
          message: trimmedMessage,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      setSent(true);
      setSujet('');
      setMessage('');
    } catch {
      Alert.alert(
        'Erreur d\'envoi',
        'Impossible de transmettre votre réclamation pour le moment. Veuillez vérifier votre connexion et réessayer.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Barre d'en-tête */}
        <View style={styles.header}>
          <View style={styles.headerTitleWrap}>
            <Text style={styles.eyebrow}>CONTACT RÉDACTION</Text>
            <Text style={styles.headerTitle}>Réclamations</Text>
          </View>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={handleClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityLabel="Fermer le formulaire de réclamation"
          >
            <Ionicons name="close" size={24} color={Colors.text} />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.intro}>
            Une erreur dans un article, un droit de réponse, une image utilisée à tort ? Décrivez
            votre réclamation ci-dessous : la rédaction de Femme d'Afrique Magazine vous répondra
            dans les meilleurs délais.
          </Text>

          {sent ? (
            <View style={styles.successCard}>
              <View style={styles.successIconWrap}>
                <Ionicons name="checkmark-circle" size={40} color="#15803D" />
              </View>
              <Text style={styles.successTitle}>Votre réclamation a bien été enregistrée</Text>
              <Text style={styles.successBody}>
                Notre équipe éditoriale a bien reçu votre message et va l'examiner avec attention.
                Nous vous adresserons un retour par e-mail dans un délai de 24 à 48 heures ouvrées.
              </Text>
              <View style={styles.successActions}>
                <TouchableOpacity style={styles.secondaryBtn} onPress={resetForm} activeOpacity={0.8}>
                  <Text style={styles.secondaryBtnText}>Envoyer une autre réclamation</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.primaryBtn} onPress={handleClose} activeOpacity={0.8}>
                  <Text style={styles.primaryBtnText}>Fermer</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.form}>
              {articleTitle ? (
                <View style={styles.contextBox}>
                  <Text style={styles.contextLabel}>Article concerné</Text>
                  <Text style={styles.contextTitle} numberOfLines={2}>
                    {articleTitle}
                  </Text>
                </View>
              ) : null}

              <View style={styles.field}>
                <Text style={styles.label}>Nom complet *</Text>
                <TextInput
                  style={styles.input}
                  value={nom}
                  onChangeText={setNom}
                  placeholder="Votre nom et prénom"
                  placeholderTextColor={Colors.textLight}
                  autoCapitalize="words"
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Adresse e-mail *</Text>
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="vous@exemple.com"
                  placeholderTextColor={Colors.textLight}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Sujet *</Text>
                <TextInput
                  style={styles.input}
                  value={sujet}
                  onChangeText={setSujet}
                  placeholder="Ex. Rectification, droit de réponse, crédit photo..."
                  placeholderTextColor={Colors.textLight}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Lien de l'article concerné (facultatif)</Text>
                <TextInput
                  style={styles.input}
                  value={articleLink}
                  onChangeText={setArticleLink}
                  placeholder="https://www.femmedafrique.net/..."
                  placeholderTextColor={Colors.textLight}
                  keyboardType="url"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Votre réclamation *</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={message}
                  onChangeText={setMessage}
                  placeholder="Détaillez votre demande ou signalement..."
                  placeholderTextColor={Colors.textLight}
                  multiline
                  numberOfLines={6}
                  textAlignVertical="top"
                />
              </View>

              <TouchableOpacity
                style={[styles.primaryBtn, submitting && styles.btnDisabled]}
                onPress={handleSubmit}
                disabled={submitting}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Envoyer ma réclamation</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'ios' ? 20 : 18,
    paddingBottom: 14,
    backgroundColor: Colors.backgroundLight,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  headerTitleWrap: {
    flex: 1,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.primary,
    marginBottom: 2,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.text,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 48,
  },
  intro: {
    fontSize: 14,
    lineHeight: 21,
    color: Colors.textSecondary,
    marginBottom: 20,
  },
  contextBox: {
    backgroundColor: Colors.backgroundLight,
    borderLeftWidth: 3,
    borderLeftColor: Colors.primary,
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  contextLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: Colors.textSecondary,
    marginBottom: 4,
  },
  contextTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.text,
  },
  form: {
    gap: 14,
  },
  field: {
    marginBottom: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.text,
    marginBottom: 6,
  },
  input: {
    backgroundColor: Colors.backgroundLight,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: Colors.text,
  },
  textArea: {
    minHeight: 130,
    paddingTop: 12,
  },
  primaryBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 24,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  successCard: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
  },
  successIconWrap: {
    marginBottom: 10,
  },
  successTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#166534',
    textAlign: 'center',
    marginBottom: 8,
  },
  successBody: {
    fontSize: 14,
    lineHeight: 21,
    color: '#15803D',
    textAlign: 'center',
    marginBottom: 20,
  },
  successActions: {
    width: '100%',
    gap: 10,
  },
  secondaryBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 24,
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: '#166534',
    fontSize: 14,
    fontWeight: '600',
  },
});
