import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getDynamicLocalUri } from "../utils/mediaCache";
import CryptoJS from "crypto-js";

const ProfileScreen = ({ navigation }) => {
  const [loading, setLoading] = useState(true);
  const [nickname, setNickname] = useState("");
  const [avatarUri, setAvatarUri] = useState(null);
  const [clientId, setClientId] = useState(null);
  const [cidInput, setCidInput] = useState("");
  const [revealedPassword, setRevealedPassword] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    try {
      let n = await SecureStore.getItemAsync("locksy_nickname");
      if (!n) {
        n = await AsyncStorage.getItem("locksy_nickname");
      }

      let a = await SecureStore.getItemAsync("locksy_avatar_uri");
      if (!a) {
        a = await AsyncStorage.getItem("locksy_avatar_uri");
      }

      const c = await SecureStore.getItemAsync("locksy_client_id");

      if (n) setNickname(n);
      if (a) setAvatarUri(getDynamicLocalUri(a));
      if (c) setClientId(c);
    } catch (e) {
      console.warn("Failed to load profile:", e);
    } finally {
      setLoading(false);
    }
  };

  const pickImage = async () => {
    try {
      const { status } =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Permission required",
          "Permission to access gallery is required.",
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      const sourceUri = result.assets?.[0]?.uri || result.uri;
      if (!result.cancelled && sourceUri) {
        // Move to permanent storage
        const filename = `profile_${Date.now()}.jpg`;
        const destUri = `${FileSystem.documentDirectory}${filename}`;
        await FileSystem.copyAsync({ from: sourceUri, to: destUri });
        setAvatarUri(destUri);

        // Auto-save the avatar change immediately for better reliability
        try {
          await SecureStore.setItemAsync("locksy_avatar_uri", destUri);
          await AsyncStorage.setItem("locksy_avatar_uri", destUri);
          console.log("[Profile] Avatar auto-saved:", destUri);
        } catch (saveErr) {
          console.warn("[Profile] Failed to auto-save avatar:", saveErr);
        }
      }
    } catch (e) {
      console.warn("Image pick error", e);
    }
  };

  const handleRevealPassword = async () => {
    if (!cidInput) {
      Alert.alert("Enter CID", "Please paste your CID to reveal password.");
      return;
    }

    try {
      const encrypted = await SecureStore.getItemAsync("locksy_password_enc");
      if (!encrypted) {
        Alert.alert("No backup", "No encrypted password backup found.");
        return;
      }
      const bytes = CryptoJS.AES.decrypt(encrypted, cidInput);
      const decrypted = bytes.toString(CryptoJS.enc.Utf8);
      if (!decrypted) {
        Alert.alert(
          "Invalid CID",
          "CID did not match backup. Unable to reveal password.",
        );
        return;
      }
      setRevealedPassword(decrypted);
    } catch (e) {
      console.warn("Reveal error", e);
      Alert.alert("Error", "Unable to reveal password.");
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      if (nickname) {
        await SecureStore.setItemAsync("locksy_nickname", nickname);
        await AsyncStorage.setItem("locksy_nickname", nickname);
      }
      if (avatarUri) {
        // We store the full URI, getDynamicLocalUri will resolve it correctly on next load
        await SecureStore.setItemAsync("locksy_avatar_uri", avatarUri);
        await AsyncStorage.setItem("locksy_avatar_uri", avatarUri);
      }
      Alert.alert("Saved", "Profile saved locally.");
    } catch (e) {
      console.warn("Save error", e);
      Alert.alert("Error", "Failed to save profile.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyCid = async () => {
    if (!clientId) return;
    await Clipboard.setStringAsync(clientId);
    Alert.alert("Copied", "Client ID copied to clipboard.");
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <Ionicons name="chevron-back" size={28} color="#1f2937" />
        </TouchableOpacity>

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
              onPress={pickImage}
              activeOpacity={0.8}
            >
              <Ionicons name="camera" size={18} color="#ffffff" />
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.title}>Profile</Text>
        <Text style={styles.description}>
          Your display name and avatar shown to peers.
        </Text>

        <View style={styles.inputContainer}>
          <Text style={styles.inputLabel}>NICKNAME</Text>
          <View style={styles.inputWrapper}>
            <TextInput
              style={styles.input}
              value={nickname}
              onChangeText={setNickname}
              placeholder="e.g. Satoshi"
              placeholderTextColor="#9ca3af"
              autoCapitalize="none"
            />
          </View>
        </View>

        <View style={styles.cidContainer}>
          <Text style={styles.inputLabel}>REVEAL PASSWORD WITH CID</Text>
          <View style={styles.cidWrapper}>
            <TextInput
              style={[styles.input, { color: "#111827" }]}
              value={cidInput}
              onChangeText={setCidInput}
              placeholder="Paste your CID here"
              placeholderTextColor="#9ca3af"
              autoCapitalize="none"
            />
            <TouchableOpacity
              style={styles.copyButton}
              onPress={handleRevealPassword}
            >
              <Ionicons name="eye" size={20} color="#2563eb" />
            </TouchableOpacity>
          </View>

          {revealedPassword && (
            <View style={{ marginTop: 12 }}>
              <Text
                style={{ fontSize: 13, color: "#111827", fontWeight: "600" }}
              >
                Recovered password:
              </Text>
              <Text
                selectable
                style={{
                  marginTop: 6,
                  fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
                  color: "#1e40af",
                }}
              >
                {revealedPassword}
              </Text>
            </View>
          )}
        </View>

        {/* Device ID Section */}
        <View style={styles.sectionDivider} />
        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => navigation.navigate("DeviceId")}
          activeOpacity={0.7}
        >
          <View style={styles.menuIconContainer}>
            <Ionicons name="phone-portrait-outline" size={24} color="#2563eb" />
          </View>
          <View style={styles.menuContent}>
            <Text style={styles.menuTitle}>Device ID</Text>
            <Text style={styles.menuDescription}>
              Share your Device ID to receive messages
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => navigation.navigate("PrivacySecurity")}
          activeOpacity={0.7}
        >
          <View style={styles.menuIconContainer}>
            <Ionicons
              name="shield-checkmark-outline"
              size={24}
              color="#059669"
            />
          </View>
          <View style={styles.menuContent}>
            <Text style={styles.menuTitle}>Privacy & Security</Text>
            <Text style={styles.menuDescription}>
              Manage your security preferences
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.saveButton, isSaving && styles.saveButtonDisabled]}
          onPress={handleSave}
          disabled={isSaving}
          activeOpacity={0.85}
        >
          {isSaving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Text style={styles.saveButtonText}>Save Profile</Text>
              <Ionicons name="checkmark" size={18} color="#ffffff" />
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#ffffff" },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#fff",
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
  avatarSection: { alignItems: "center", marginBottom: 18 },
  avatarContainer: { position: "relative" },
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
  avatarImage: { width: 94, height: 94, borderRadius: 47 },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: "#111827",
    textAlign: "center",
    marginBottom: 6,
  },
  description: {
    fontSize: 14,
    color: "#6b7280",
    textAlign: "center",
    marginBottom: 18,
  },
  inputContainer: { marginBottom: 18 },
  inputLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#374151",
    marginBottom: 8,
    letterSpacing: 0.8,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f9fafb",
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#e5e7eb",
    paddingHorizontal: 12,
    height: 56,
  },
  input: { flex: 1, fontSize: 16, color: "#111827", fontWeight: "500" },
  cidContainer: { marginBottom: 24 },
  cidWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#eff6ff",
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#bfdbfe",
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 10,
  },
  cidText: {
    flex: 1,
    fontSize: 13,
    color: "#1e40af",
    fontWeight: "600",
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  copyButton: { padding: 6 },
  saveButton: {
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
  saveButtonDisabled: { backgroundColor: "#93c5fd" },
  saveButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: 0.3,
  },
  sectionDivider: {
    height: 12,
    backgroundColor: "#f9fafb",
    marginHorizontal: -24,
    marginVertical: 20,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 0,
    borderBottomWidth: 1,
    borderBottomColor: "#f3f4f6",
  },
  menuIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#f0f9ff",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  menuContent: {
    flex: 1,
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: "#111827",
    marginBottom: 2,
  },
  menuDescription: {
    fontSize: 12,
    color: "#9ca3af",
  },
});

export default ProfileScreen;
