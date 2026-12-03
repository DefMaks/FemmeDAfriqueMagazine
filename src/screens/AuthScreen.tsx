// src/screens/AuthScreen.tsx
import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    Alert,
    ScrollView,
    KeyboardAvoidingView,
    Platform,
    ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../theme/colors';
import { profileService } from '../services/profileService';
import { sessionService } from '../services/sessionService';
import { analyticsService } from '../services/analytics.simple';

type AuthMode = 'login' | 'register' | 'forgot';

const AuthScreen = ({ navigation }: any) => {
    const [mode, setMode] = useState<AuthMode>('login');
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [resetSentEmail, setResetSentEmail] = useState<string | null>(null);

    useEffect(() => {
        const title =
            mode === 'login'
                ? 'Connexion'
                : mode === 'register'
                ? 'Créer un compte'
                : 'Récupération du compte';
        navigation?.setOptions?.({ title });
    }, [mode, navigation]);

    const handleLogin = async () => {
        if (!email.trim() || !password) {
            Alert.alert('Erreur', 'Veuillez remplir tous les champs');
            return;
        }

        setIsLoading(true);
        try {
            // Authentifier via le service de profil
            await profileService.login({ email: email.trim(), password });

            // Créer une session
            await sessionService.createSession();

            // Analytics tracking
            await analyticsService.trackAuth('login_success', email.trim());

            Alert.alert('Connexion réussie', 'Bienvenue !');
            navigation.goBack();

        } catch (error: any) {
            await analyticsService.trackAuth('login_failed', email.trim());
            Alert.alert('Erreur', error.message || 'Identifiants incorrects');
        } finally {
            setIsLoading(false);
        }
    };

    const handleRegister = async () => {
        if (!username.trim() || !email.trim() || !password) {
            Alert.alert('Erreur', 'Veuillez remplir tous les champs');
            return;
        }

        if (password !== confirmPassword) {
            Alert.alert('Erreur', 'Les mots de passe ne correspondent pas');
            return;
        }

        if (password.length < 6) {
            Alert.alert('Erreur', 'Le mot de passe doit contenir au moins 6 caractères');
            return;
        }

        setIsLoading(true);
        try {
            // Créer le profil
            const profile = await profileService.createProfile(username.trim(), email.trim(), password);

            // Créer une session avec le user_id
            await sessionService.createSession(profile.id);

            // Analytics tracking
            await analyticsService.trackAuth('signup', username.trim());

            Alert.alert(
                'Compte créé',
                "Votre compte Femme d'Afrique a été créé avec succès ! Si un e-mail de confirmation vous a été envoyé, pensez à valider votre boîte de réception.",
                [{ text: 'Continuer', onPress: () => navigation.goBack() }]
            );

        } catch (error: any) {
            await analyticsService.trackAuth('login_failed', username.trim());
            Alert.alert('Erreur', error.message || 'Impossible de créer le compte');
        } finally {
            setIsLoading(false);
        }
    };

    const handleForgotPassword = async () => {
        const cleanEmail = email.trim().toLowerCase();
        if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            Alert.alert('Adresse e-mail invalide', 'Veuillez saisir l’adresse e-mail associée à votre compte.');
            return;
        }

        setIsLoading(true);
        try {
            await profileService.resetPassword(cleanEmail);
            await analyticsService.trackAuth('password_reset', cleanEmail);
            setResetSentEmail(cleanEmail);
            Alert.alert(
                'E-mail envoyé',
                `Si un compte existe pour ${cleanEmail}, un lien de réinitialisation vient de vous être envoyé. Ouvrez le lien reçu pour définir votre nouveau mot de passe, puis revenez vous connecter.`
            );
        } catch (error: any) {
            Alert.alert('Erreur', error.message || "Impossible d'envoyer l'e-mail de réinitialisation");
        } finally {
            setIsLoading(false);
        }
    };

    const handleSubmit = () => {
        if (mode === 'login') {
            handleLogin();
        } else if (mode === 'register') {
            handleRegister();
        } else {
            handleForgotPassword();
        }
    };

    const switchMode = (nextMode: AuthMode) => {
        setMode(nextMode);
        setResetSentEmail(null);
        if (nextMode === 'forgot') {
            setPassword('');
            setConfirmPassword('');
            return;
        }
        if (nextMode === 'login' && mode === 'forgot') {
            // Conserver l'adresse e-mail déjà saisie lors du retour à la connexion
            setPassword('');
            setConfirmPassword('');
            return;
        }
        setUsername('');
        setEmail('');
        setPassword('');
        setConfirmPassword('');
    };

    return (
        <KeyboardAvoidingView
            style={styles.container}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
            <ScrollView contentContainerStyle={styles.scrollContainer} keyboardShouldPersistTaps="handled">
                <View style={styles.header}>
                    <Ionicons
                        name={mode === 'forgot' ? 'key-outline' : 'person-circle-outline'}
                        size={80}
                        color={Colors.primary}
                    />
                    <Text style={styles.title}>
                        {mode === 'login'
                            ? 'Connexion'
                            : mode === 'register'
                            ? 'Créer un compte'
                            : 'Mot de passe oublié'}
                    </Text>
                    <Text style={styles.subtitle}>
                        {mode === 'login'
                            ? 'Accédez à votre profil personnalisé'
                            : mode === 'register'
                            ? 'Rejoignez la communauté FAM'
                            : 'Saisissez votre adresse e-mail pour recevoir un lien de réinitialisation de votre mot de passe.'}
                    </Text>
                </View>

                <View style={styles.form}>
                    {/* Champ Email - toujours affiché */}
                    <View style={styles.inputGroup}>
                        <Ionicons name="mail-outline" size={20} color={Colors.textSecondary} />
                        <TextInput
                            style={styles.input}
                            placeholder="Adresse e-mail"
                            placeholderTextColor={Colors.textLight}
                            value={email}
                            onChangeText={(text) => {
                                setEmail(text);
                                if (resetSentEmail) setResetSentEmail(null);
                            }}
                            keyboardType="email-address"
                            autoCapitalize="none"
                            autoCorrect={false}
                            textContentType="emailAddress"
                        />
                    </View>

                    {/* Champ Username - seulement en mode register */}
                    {mode === 'register' && (
                        <View style={styles.inputGroup}>
                            <Ionicons name="person-outline" size={20} color={Colors.textSecondary} />
                            <TextInput
                                style={styles.input}
                                placeholder="Nom d'utilisateur"
                                placeholderTextColor={Colors.textLight}
                                value={username}
                                onChangeText={setUsername}
                                autoCapitalize="none"
                                autoCorrect={false}
                            />
                        </View>
                    )}

                    {/* Champ Mot de passe - en mode login et register */}
                    {mode !== 'forgot' && (
                        <View style={styles.inputGroup}>
                            <Ionicons name="lock-closed-outline" size={20} color={Colors.textSecondary} />
                            <TextInput
                                style={styles.input}
                                placeholder="Mot de passe"
                                placeholderTextColor={Colors.textLight}
                                value={password}
                                onChangeText={setPassword}
                                secureTextEntry={!showPassword}
                                textContentType={mode === 'login' ? 'password' : 'newPassword'}
                            />
                            <TouchableOpacity
                                onPress={() => setShowPassword(!showPassword)}
                                style={styles.eyeIcon}
                            >
                                <Ionicons
                                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                                    size={20}
                                    color={Colors.textSecondary}
                                />
                            </TouchableOpacity>
                        </View>
                    )}

                    {/* Lien Mot de passe oublié - en mode login */}
                    {mode === 'login' && (
                        <TouchableOpacity
                            style={styles.forgotLink}
                            onPress={() => switchMode('forgot')}
                            activeOpacity={0.7}
                        >
                            <Text style={styles.forgotLinkText}>Mot de passe oublié ?</Text>
                        </TouchableOpacity>
                    )}

                    {mode === 'register' && (
                        <View style={styles.inputGroup}>
                            <Ionicons name="lock-closed-outline" size={20} color={Colors.textSecondary} />
                            <TextInput
                                style={styles.input}
                                placeholder="Confirmer le mot de passe"
                                placeholderTextColor={Colors.textLight}
                                value={confirmPassword}
                                onChangeText={setConfirmPassword}
                                secureTextEntry={!showConfirmPassword}
                                textContentType="newPassword"
                            />
                            <TouchableOpacity
                                onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                                style={styles.eyeIcon}
                            >
                                <Ionicons
                                    name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                                    size={20}
                                    color={Colors.textSecondary}
                                />
                            </TouchableOpacity>
                        </View>
                    )}

                    {mode === 'forgot' && resetSentEmail && (
                        <View style={styles.infoBanner}>
                            <Ionicons name="checkmark-circle-outline" size={20} color="#15803D" style={styles.infoBannerIcon} />
                            <Text style={styles.infoBannerText}>
                                Un lien de réinitialisation a été envoyé à {resetSentEmail}. Vérifiez aussi vos courriers indésirables (spams), puis reconnectez-vous avec votre nouveau mot de passe.
                            </Text>
                        </View>
                    )}
                </View>

                <TouchableOpacity
                    style={[styles.submitButton, isLoading && styles.disabledButton]}
                    onPress={handleSubmit}
                    disabled={isLoading}
                >
                    {isLoading ? (
                        <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                        <Text style={styles.submitButtonText}>
                            {mode === 'login'
                                ? 'Se connecter'
                                : mode === 'register'
                                ? 'Créer le compte'
                                : 'Envoyer le lien de réinitialisation'}
                        </Text>
                    )}
                </TouchableOpacity>

                {mode === 'forgot' ? (
                    <TouchableOpacity style={styles.toggleButton} onPress={() => switchMode('login')}>
                        <Text style={styles.toggleButtonText}>Retour à la connexion</Text>
                    </TouchableOpacity>
                ) : (
                    <TouchableOpacity
                        style={styles.toggleButton}
                        onPress={() => switchMode(mode === 'login' ? 'register' : 'login')}
                    >
                        <Text style={styles.toggleButtonText}>
                            {mode === 'login'
                                ? 'Pas encore de compte ? Créer un compte'
                                : 'Déjà un compte ? Se connecter'}
                        </Text>
                    </TouchableOpacity>
                )}
            </ScrollView>
        </KeyboardAvoidingView>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.background,
    },
    scrollContainer: {
        flexGrow: 1,
        justifyContent: 'center',
        padding: 20,
    },
    header: {
        alignItems: 'center',
        marginBottom: 36,
    },
    title: {
        fontSize: 28,
        fontWeight: 'bold',
        color: Colors.text,
        marginTop: 20,
        textAlign: 'center',
    },
    subtitle: {
        fontSize: 15,
        color: Colors.textSecondary,
        textAlign: 'center',
        marginTop: 8,
        lineHeight: 22,
    },
    form: {
        marginBottom: 24,
    },
    inputGroup: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.backgroundLight,
        borderRadius: 12,
        paddingHorizontal: 15,
        marginBottom: 15,
        borderWidth: 1,
        borderColor: Colors.border,
    },
    input: {
        flex: 1,
        padding: 15,
        fontSize: 16,
        color: Colors.text,
    },
    eyeIcon: {
        padding: 10,
        justifyContent: 'center',
        alignItems: 'center',
    },
    forgotLink: {
        alignSelf: 'flex-end',
        marginTop: -4,
        marginBottom: 8,
        paddingVertical: 4,
    },
    forgotLinkText: {
        color: Colors.primary,
        fontSize: 14,
        fontWeight: '600',
    },
    infoBanner: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        backgroundColor: '#F0FDF4',
        borderWidth: 1,
        borderColor: '#BBF7D0',
        borderRadius: 12,
        padding: 14,
        marginTop: 4,
    },
    infoBannerIcon: {
        marginRight: 10,
        marginTop: 1,
    },
    infoBannerText: {
        flex: 1,
        fontSize: 13,
        lineHeight: 19,
        color: '#166534',
    },
    submitButton: {
        backgroundColor: Colors.primary,
        padding: 18,
        borderRadius: 12,
        alignItems: 'center',
        marginBottom: 20,
    },
    disabledButton: {
        backgroundColor: Colors.textSecondary,
    },
    submitButtonText: {
        color: Colors.backgroundLight,
        fontSize: 17,
        fontWeight: 'bold',
        textAlign: 'center',
    },
    toggleButton: {
        alignItems: 'center',
        paddingVertical: 6,
    },
    toggleButtonText: {
        color: Colors.primary,
        fontSize: 16,
        fontWeight: '500',
    },
});

export default AuthScreen;
