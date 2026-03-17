import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  Image,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import EnhancedStorageService from "../utils/storageEnhanced";
import connectionManager from "../utils/connectionManager";
import AsyncStorage from "@react-native-async-storage/async-storage";
import socketService from "../utils/socketService";

const EMOJI_AVATARS = [
  "💻",
  "🔒",
  "₿",
  "🚀",
  "🎯",
  "💡",
  "🌟",
  "🔥",
  "⚡",
  "🎨",
];

const NewGroupScreen = ({ navigation }) => {
  const [groupName, setGroupName] = useState("");
  const [description, setDescription] = useState("");
  const [groupImage, setGroupImage] = useState(null);
  const [isClosedGroup, setIsClosedGroup] = useState(true);
  const [requireApproval, setRequireApproval] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  /**
   * Get random emoji avatar
   */
  const getRandomAvatar = () => {
    return EMOJI_AVATARS[Math.floor(Math.random() * EMOJI_AVATARS.length)];
  };

  /**
   * Handle group image picker
   */
  const handlePickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: [ImagePicker.MediaType.Image],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled) {
        setGroupImage(result.assets[0].uri);
      }
    } catch (error) {
      console.error("Error picking image:", error);
      Alert.alert("Error", "Failed to pick image. Please try again.");
    }
  };

  /**
   * Handle group creation with validation and storage
   */
  const handleCreateGroup = async () => {
    // Validation
    if (!groupName.trim()) {
      Alert.alert("Error", "Please enter a group name");
      return;
    }

    if (groupName.trim().length < 10) {
      Alert.alert("Error", "Group name must be at least 10 characters");
      return;
    }

    setIsCreating(true);

    try {
      const avatar = groupImage || getRandomAvatar();

      const myPhone = await AsyncStorage.getItem("userPhoneNumber");
      const myNormalizedPhone = socketService.normalizePhoneNumber(myPhone);

      // Create group object
      const newGroup = {
        id: EnhancedStorageService.generateId(),
        name: groupName.trim(),
        description: description.trim() || null,
        avatar,
        members: [{ phoneNumber: myNormalizedPhone, name: "You (Admin)", status: "accepted" }],
        adminPhone: myNormalizedPhone,
        createdBy: myNormalizedPhone,
        isClosedGroup,
        requireApproval,
        createdAt: Date.now(),
      };

      // 1. Save to AsyncStorage locally
      const savedGroup = await EnhancedStorageService.saveGroup(newGroup);

      // 2. Broadcast to server so all members get notified
      await connectionManager.createGroup(savedGroup);

      // Show success message and navigate
      Alert.alert(
        "Success",
        `Group "${savedGroup.name}" created successfully!`,
        [
          {
            text: "OK",
            onPress: () => {
              // Close modal and return to Groups tab
              navigation.goBack();
            },
          },
        ],
      );
    } catch (error) {
      console.error("Error creating group:", error);
      Alert.alert("Error", "Failed to create group. Please try again.", [
        { text: "OK" },
      ]);
    } finally {
      setIsCreating(false);
    }
  };

  /**
   * Check if form is valid
   */
  const isFormValid = () => {
    return groupName.trim().length >= 10 && !isCreating;
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 20}
    >
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            activeOpacity={0.7}
            disabled={isCreating}
          >
            <Ionicons name="chevron-back" size={28} color="#1f2937" />
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.createButton,
              !isFormValid() && styles.createButtonDisabled,
            ]}
            onPress={handleCreateGroup}
            disabled={!isFormValid()}
            activeOpacity={0.7}
          >
            {isCreating ? (
              <ActivityIndicator size="small" color="#2563eb" />
            ) : (
              <Text
                style={[
                  styles.createText,
                  !isFormValid() && styles.createTextDisabled,
                ]}
              >
                Create
              </Text>
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.title}>New Group</Text>

        {/* Group Photo */}
        <View style={styles.photoSection}>
          <TouchableOpacity
            style={styles.photoContainer}
            activeOpacity={0.8}
            onPress={handlePickImage}
            disabled={isCreating}
          >
            {groupImage ? (
              <Image source={{ uri: groupImage }} style={styles.photoImage} />
            ) : (
              <View style={styles.photoPlaceholder}>
                <Ionicons name="camera" size={32} color="#2563eb" />
              </View>
            )}
            <Text style={styles.photoLabel}>
              {groupImage ? "Change" : "Add"} Group Photo
            </Text>
          </TouchableOpacity>
        </View>

        {/* Group Name */}
        <View style={styles.inputContainer}>
          <Text style={styles.inputLabel}>
            GROUP NAME{" "}
            <Text style={styles.required}>(REQUIRED - MIN 10 CHARS)</Text>
          </Text>
          <TextInput
            style={styles.input}
            value={groupName}
            onChangeText={setGroupName}
            placeholder="Enter name"
            placeholderTextColor="#9ca3af"
            autoCapitalize="words"
            maxLength={50}
            editable={!isCreating}
          />
          <Text style={styles.charCount}>{groupName.length}/50</Text>
        </View>

        {/* Description */}
        <View style={styles.inputContainer}>
          <Text style={styles.inputLabel}>
            DESCRIPTION <Text style={styles.optional}>(OPTIONAL)</Text>
          </Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={description}
            onChangeText={setDescription}
            placeholder="What is this group for?"
            placeholderTextColor="#9ca3af"
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            maxLength={200}
            editable={!isCreating}
          />
          <Text style={styles.charCount}>{description.length}/200</Text>
        </View>

        {/* Privacy Settings */}
        <Text style={styles.sectionTitle}>PRIVACY SETTINGS</Text>

        <View style={styles.settingCard}>
          <View style={styles.settingIcon}>
            <Ionicons name="lock-closed" size={24} color="#2563eb" />
          </View>
          <View style={styles.settingContent}>
            <Text style={styles.settingTitle}>Closed Group</Text>
            <Text style={styles.settingSubtitle}>
              Only members see messages
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.radio, isClosedGroup && styles.radioActive]}
            onPress={() => !isCreating && setIsClosedGroup(!isClosedGroup)}
            activeOpacity={0.7}
            disabled={isCreating}
          >
            {isClosedGroup && <View style={styles.radioInner} />}
          </TouchableOpacity>
        </View>

        <View style={styles.settingCard}>
          <View style={styles.settingIcon}>
            <Ionicons name="checkmark-circle" size={24} color="#059669" />
          </View>
          <View style={styles.settingContent}>
            <Text style={styles.settingTitle}>Approval Mode</Text>
            <Text style={styles.settingSubtitle}>Admin must approve joins</Text>
          </View>
          <TouchableOpacity
            style={[styles.radio, requireApproval && styles.radioActive]}
            onPress={() => !isCreating && setRequireApproval(!requireApproval)}
            activeOpacity={0.7}
            disabled={isCreating}
          >
            {requireApproval && <View style={styles.radioInner} />}
          </TouchableOpacity>
        </View>

        {/* Security Notice */}
        <View style={styles.securityNotice}>
          <Ionicons name="shield-checkmark" size={20} color="#2563eb" />
          <Text style={styles.securityText}>
            This group is end-to-end encrypted. Group keys are generated on your
            device and never leave it. Zero server trust architecture is active.
          </Text>
        </View>

        {/* Confirm Button */}
        <TouchableOpacity
          style={[
            styles.confirmButton,
            !isFormValid() && styles.confirmButtonDisabled,
          ]}
          onPress={handleCreateGroup}
          disabled={!isFormValid()}
          activeOpacity={0.85}
        >
          {isCreating ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <Text style={styles.confirmButtonText}>Confirm Group Creation</Text>
          )}
        </TouchableOpacity>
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
    paddingBottom: 40,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: Platform.OS === "ios" ? 60 : 40,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#f3f4f6",
  },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  backText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#2563eb",
  },
  createButton: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 10,
    minWidth: 80,
    alignItems: "center",
  },
  createButtonDisabled: {
    opacity: 0.4,
  },
  createText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#2563eb",
  },
  createTextDisabled: {
    color: "#9ca3af",
  },
  title: {
    fontSize: 32,
    fontWeight: "800",
    color: "#111827",
    paddingHorizontal: 20,
    marginTop: 20,
    marginBottom: 24,
    letterSpacing: -0.5,
  },
  photoSection: {
    alignItems: "center",
    marginBottom: 32,
  },
  photoContainer: {
    alignItems: "center",
  },
  photoPlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: "#eff6ff",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#bfdbfe",
    borderStyle: "dashed",
    marginBottom: 12,
  },
  photoImage: {
    width: 100,
    height: 100,
    borderRadius: 50,
    marginBottom: 12,
  },
  photoLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#2563eb",
  },
  inputContainer: {
    paddingHorizontal: 20,
    marginBottom: 24,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#374151",
    marginBottom: 10,
    letterSpacing: 0.8,
  },
  required: {
    color: "#ef4444",
  },
  optional: {
    color: "#6b7280",
    fontSize: 11,
  },
  input: {
    backgroundColor: "#f9fafb",
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#e5e7eb",
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: "#111827",
    fontWeight: "500",
  },
  textArea: {
    height: 100,
    paddingTop: 14,
  },
  charCount: {
    fontSize: 12,
    color: "#9ca3af",
    marginTop: 6,
    textAlign: "right",
    fontWeight: "500",
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#6b7280",
    paddingHorizontal: 20,
    marginBottom: 16,
    marginTop: 8,
    letterSpacing: 1,
  },
  settingCard: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#f3f4f6",
    backgroundColor: "#ffffff",
    marginBottom: 1,
  },
  settingIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#f9fafb",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
  },
  settingContent: {
    flex: 1,
  },
  settingTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 3,
  },
  settingSubtitle: {
    fontSize: 13,
    color: "#6b7280",
    fontWeight: "500",
  },
  radio: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#d1d5db",
    justifyContent: "center",
    alignItems: "center",
  },
  radioActive: {
    borderColor: "#2563eb",
  },
  radioInner: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#2563eb",
  },
  securityNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#eff6ff",
    borderRadius: 14,
    padding: 16,
    marginHorizontal: 20,
    marginTop: 24,
    marginBottom: 24,
    gap: 12,
    borderWidth: 1,
    borderColor: "#bfdbfe",
  },
  securityText: {
    flex: 1,
    fontSize: 13,
    color: "#1e40af",
    lineHeight: 19,
    fontWeight: "500",
  },
  confirmButton: {
    backgroundColor: "#2563eb",
    borderRadius: 14,
    height: 56,
    justifyContent: "center",
    alignItems: "center",
    marginHorizontal: 20,
    shadowColor: "#2563eb",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  confirmButtonDisabled: {
    backgroundColor: "#93c5fd",
    shadowOpacity: 0.1,
  },
  confirmButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: 0.3,
  },
});

export default NewGroupScreen;
