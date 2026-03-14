import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Image,
  StatusBar,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import CryptoJS from "crypto-js";
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from "@react-native-async-storage/async-storage";

const IdentityScreen = ({ navigation, route }) => {
  const [nickname, setNickname] = useState("");
  const [showTooltip, setShowTooltip] = useState(false);
  const [avatarUri, setAvatarUri] = useState(null);
  const [clientId, setClientId] = useState("");

  useEffect(() => {
    // Generate or load unique client ID
    initializeClientId();
  }, []);

  const initializeClientId = async () => {
    try {
      // Check if we already have a stored client ID
      let storedId = await SecureStore.getItemAsync("locksy_client_id");
      if (storedId) {
        setClientId(storedId);
        return;
      }

      // Generate a new unique ID using crypto
      const randomBytes = await Crypto.getRandomBytes(16);
      const hexString = randomBytes
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
      const newId = `locksy_${hexString}`;

      await SecureStore.setItemAsync("locksy_client_id", newId);
      setClientId(newId);
      console.log("[IdentityScreen] Generated unique client ID:", newId);
    } catch (e) {
      console.warn("Failed to initialize client ID:", e);
      // Fallback: generate a temporary ID using timestamp and random
      const fallbackId = `locksy_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      setClientId(fallbackId);
    }
  };

  const handleCopyId = async () => {
    await Clipboard.setStringAsync(clientId);
    setShowTooltip(true);
    setTimeout(() => setShowTooltip(false), 2000);
  };

  const pickImage = async () => {
    try {
      const { status } =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        alert("Permission to access gallery is required!");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      // Support both legacy and new API shapes
      const sourceUri = result.assets?.[0]?.uri || result.uri;
      if (!result.cancelled && sourceUri) {
        // Move to permanent storage
        const filename = `profile_${Date.now()}.jpg`;
        const destUri = `${FileSystem.documentDirectory}${filename}`;
        await FileSystem.copyAsync({ from: sourceUri, to: destUri });
        setAvatarUri(destUri);
      }
    } catch (e) {
      console.warn("Image pick error", e);
    }
  };

  const handleCreateIdentity = async () => {
    if (!nickname.trim()) return;

    try {
      // Persist identity locally so future logins can skip this step
      await SecureStore.setItemAsync("locksy_nickname", nickname);
      await AsyncStorage.setItem("locksy_nickname", nickname);

      if (avatarUri) {
        await SecureStore.setItemAsync("locksy_avatar_uri", avatarUri);
        await AsyncStorage.setItem("locksy_avatar_uri", avatarUri);
      }
      // Store client id as well
      await SecureStore.setItemAsync("locksy_client_id", clientId);
      await AsyncStorage.setItem("locksy_client_id", clientId);

      // If password was passed from Setup, encrypt it using CID and store backup
      const passwordPlain = route?.params?.passwordPlain;
      if (passwordPlain) {
        try {
          const encrypted = CryptoJS.AES.encrypt(
            passwordPlain,
            clientId,
          ).toString();
          await SecureStore.setItemAsync("locksy_password_enc", encrypted);
        } catch (e) {
          console.warn("Failed to encrypt password backup:", e);
        }
      }
    } catch (e) {
      console.warn("Failed to save identity:", e);
    }

    // Check if phone is already set before routing
    try {
      const userPhone = await AsyncStorage.getItem("userPhoneNumber");

      if (userPhone) {
        // Phone already set - go directly to MainTabs
        console.log("[Identity] Phone already set, going to MainTabs");
        navigation.navigate("MainTabs");
      } else {
        // Phone not set - go to PhoneSetup first
        console.log("[Identity] Phone not set, going to PhoneSetup");
        navigation.navigate("PhoneSetup");
      }
    } catch (error) {
      console.error("[Identity] Error checking phone:", error);
      // On error, go to PhoneSetup as safeguard
      navigation.navigate("PhoneSetup");
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
        >
          <Ionicons name="chevron-back" size={28} color="#1f2937" />
        </TouchableOpacity>

        {/* Progress Indicator */}
        <View style={styles.progressContainer}>
          <View style={styles.progressBar} />
          <View style={styles.progressBar} />
          <View style={styles.progressBarInactive} />
        </View>

        {/* Avatar Section */}
        <View style={styles.avatarSection}>
          <View style={styles.avatarContainer}>
            <View style={styles.avatarPlaceholder}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
              ) : (
                <Ionicons name="person" size={48} color="#9ca3af" />
              )}
            </View>
            <TouchableOpacity
              style={styles.editButton}
              activeOpacity={0.8}
              onPress={pickImage}
            >
              <Ionicons name="camera" size={20} color="#ffffff" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Title */}
        <Text style={styles.title}>Choose your handle</Text>
        <Text style={styles.description}>
          This is how your peers will identify you in{"\n"}the network.
        </Text>

        {/* Nickname Input */}
        <View style={styles.inputContainer}>
          <View style={styles.labelRow}>
            <Text style={styles.inputLabel}>NICKNAME</Text>
            <Text style={styles.requiredBadge}>Required</Text>
          </View>
          <View style={styles.inputWrapper}>
            <Ionicons
              name="at-outline"
              size={20}
              color="#9ca3af"
              style={styles.inputIcon}
            />
            <TextInput
              style={styles.input}
              value={nickname}
              onChangeText={setNickname}
              placeholder="e.g. Satoshi"
              placeholderTextColor="#9ca3af"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={handleCreateIdentity}
            />
          </View>
        </View>

        {/* Client ID Section */}
        <View style={styles.cidContainer}>
          <View style={styles.labelRow}>
            <Text style={styles.inputLabel}>YOUR UNIQUE CID</Text>
            <TouchableOpacity style={styles.infoButton} activeOpacity={0.7}>
              <Ionicons
                name="information-circle-outline"
                size={18}
                color="#2563eb"
              />
            </TouchableOpacity>
          </View>

          <View style={styles.cidWrapper}>
            <View style={styles.cidIconContainer}>
              <Ionicons name="fingerprint" size={20} color="#2563eb" />
            </View>
            <Text style={styles.cidText} numberOfLines={1}>
              {clientId}
            </Text>
            <TouchableOpacity
              style={styles.copyButton}
              onPress={handleCopyId}
              activeOpacity={0.7}
            >
              <Ionicons name="copy-outline" size={20} color="#2563eb" />
            </TouchableOpacity>
          </View>

          {showTooltip && (
            <View style={styles.tooltip}>
              <Ionicons name="checkmark-circle" size={16} color="#10b981" />
              <Text style={styles.tooltipText}>Copied to clipboard!</Text>
            </View>
          )}

          <View style={styles.infoBox}>
            <Ionicons
              name="shield-checkmark-outline"
              size={18}
              color="#2563eb"
            />
            <Text style={styles.infoText}>
              The Client Identifier (CID) is your permanent cryptographic
              fingerprint. It's stored locally and cannot be changed.
            </Text>
          </View>
        </View>

        {/* Create Button */}
        <TouchableOpacity
          style={[
            styles.createButton,
            !nickname.trim() && styles.createButtonDisabled,
          ]}
          onPress={handleCreateIdentity}
          disabled={!nickname.trim()}
          activeOpacity={0.85}
        >
          <Text style={styles.createButtonText}>Create Identity</Text>
          <Ionicons name="arrow-forward" size={20} color="#ffffff" />
        </TouchableOpacity>

        {/* Progress Footer */}
        <View style={styles.progressFooter}>
          <View style={styles.progressDot} />
          <View style={styles.progressDotActive} />
          <View style={styles.progressDot} />
          <View style={styles.progressDot} />
        </View>
        <Text style={styles.progressText}>IDENTITY SETUP • STEP 2 OF 4</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: Platform.OS === "ios" ? 60 : 40,
    paddingBottom: 40,
  },
  backButton: {
    alignSelf: "flex-start",
    padding: 8,
    marginLeft: -8,
    marginBottom: 20,
  },
  progressContainer: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 32,
  },
  progressBar: {
    flex: 1,
    height: 4,
    backgroundColor: "#2563eb",
    borderRadius: 2,
  },
  progressBarInactive: {
    flex: 1,
    height: 4,
    backgroundColor: "#e5e7eb",
    borderRadius: 2,
  },
  avatarSection: {
    alignItems: "center",
    marginBottom: 28,
  },
  avatarContainer: {
    position: "relative",
  },
  avatarPlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: "#f3f4f6",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 3,
    borderColor: "#e5e7eb",
  },
  editButton: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#2563eb",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 3,
    borderColor: "#ffffff",
  },
  avatarImage: {
    width: 94,
    height: 94,
    borderRadius: 47,
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    color: "#111827",
    textAlign: "center",
    marginBottom: 12,
    letterSpacing: -0.5,
  },
  description: {
    fontSize: 15,
    color: "#6b7280",
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 36,
  },
  inputContainer: {
    marginBottom: 28,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#374151",
    letterSpacing: 0.8,
  },
  requiredBadge: {
    fontSize: 11,
    fontWeight: "600",
    color: "#ef4444",
    backgroundColor: "#fee2e2",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f9fafb",
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#e5e7eb",
    paddingHorizontal: 16,
    height: 56,
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 16,
    color: "#111827",
    fontWeight: "500",
  },
  cidContainer: {
    marginBottom: 32,
  },
  infoButton: {
    padding: 2,
  },
  cidWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#eff6ff",
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#bfdbfe",
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
  },
  cidIconContainer: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "#ffffff",
    justifyContent: "center",
    alignItems: "center",
  },
  cidText: {
    flex: 1,
    fontSize: 13,
    color: "#1e40af",
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
    fontWeight: "600",
  },
  copyButton: {
    padding: 6,
  },
  tooltip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#86efac",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 12,
    gap: 6,
  },
  tooltipText: {
    fontSize: 13,
    color: "#166534",
    fontWeight: "600",
  },
  infoBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#f9fafb",
    borderRadius: 12,
    padding: 16,
    marginTop: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: "#4b5563",
    lineHeight: 19,
  },
  createButton: {
    backgroundColor: "#2563eb",
    borderRadius: 14,
    height: 56,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    marginBottom: 24,
    shadowColor: "#2563eb",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  createButtonDisabled: {
    backgroundColor: "#93c5fd",
    shadowOpacity: 0.1,
  },
  createButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: 0.3,
  },
  progressFooter: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    marginBottom: 12,
  },
  progressDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#e5e7eb",
  },
  progressDotActive: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#2563eb",
  },
  progressText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#9ca3af",
    textAlign: "center",
    letterSpacing: 1,
  },
});

export default IdentityScreen;
