import React, { useState, useEffect, useCallback } from "react";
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
  FlatList,
  Animated,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context"; // ✅ Fix 1: import from safe-area-context
import { Ionicons } from "@expo/vector-icons";
import * as Contacts from "expo-contacts";
import * as ImagePicker from "expo-image-picker";
import AsyncStorage from "@react-native-async-storage/async-storage";
import EnhancedStorageService from "../utils/storageEnhanced";
import { useChat } from "../context/ChatContext";
import connectionManager from "../utils/connectionManager";
import * as SecureStore from "expo-secure-store";
import * as FileSystem from "expo-file-system/legacy";

/**
 * NewGroupScreenV2 - WhatsApp-style group creation
 *
 * Features:
 * - Pick contacts from phone
 * - Auto-sync members by phone number
 * - Members see group immediately
 * - Real-time broadcast via Socket.IO
 */

const NewGroupScreenV2 = ({ navigation }) => {
  const { createGroup } = useChat();

  // Form state
  const [groupName, setGroupName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [groupImage, setGroupImage] = useState(null);

  // UI state
  const [showContactPicker, setShowContactPicker] = useState(false);
  const [contacts, setContacts] = useState([]);
  const [filteredContacts, setFilteredContacts] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [hasPermission, setHasPermission] = useState(false);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [userPhoneNumber, setUserPhoneNumber] = useState(null);

  // Load user's phone number
  useEffect(() => {
    const loadUserPhone = async () => {
      const phone = await AsyncStorage.getItem("userPhoneNumber");
      setUserPhoneNumber(phone);
    };
    loadUserPhone();
  }, []);

  // Request contacts permission
  useEffect(() => {
    requestContactsPermission();
  }, []);

  const requestContactsPermission = async () => {
    try {
      const { status } = await Contacts.requestPermissionsAsync();
      setHasPermission(status === "granted");

      if (status === "granted") {
        loadContacts();
      }
    } catch (error) {
      console.error("[NewGroupV2] Permission error:", error);
    }
  };

  // Normalize phone number
  const normalizePhoneNumber = (phone) => {
    if (!phone) return "";
    const digits = phone.replace(/\D/g, "");
    if (digits.length >= 11) return `+${digits}`;
    if (digits.length === 10) return `+91${digits}`;
    return `+${digits}`;
  };

  // Load phone contacts
  const loadContacts = async () => {
    try {
      setLoadingContacts(true);
      const { data } = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.PhoneNumbers, Contacts.Fields.Name],
      });

      if (data.length > 0) {
        const formattedContacts = data
          .filter(
            (contact) =>
              contact.phoneNumbers && contact.phoneNumbers.length > 0,
          )
          .map((contact) => ({
            id: contact.id,
            name: contact.name,
            phoneNumbers: contact.phoneNumbers.map((pn) => ({
              number: normalizePhoneNumber(pn.number),
              label: pn.label,
            })),
            firstPhone: normalizePhoneNumber(contact.phoneNumbers[0]?.number),
          }))
          .sort((a, b) => a.name.localeCompare(b.name));

        setContacts(formattedContacts);
        setFilteredContacts(formattedContacts);
      }
    } catch (error) {
      console.error("[NewGroupV2] Load contacts error:", error);
    } finally {
      setLoadingContacts(false);
    }
  };

  // Filter contacts by search
  const handleSearchContacts = (text) => {
    setSearchQuery(text);

    if (!text.trim()) {
      setFilteredContacts(contacts);
      return;
    }

    const query = text.toLowerCase();
    const filtered = contacts.filter((contact) =>
      contact.name.toLowerCase().includes(query),
    );

    setFilteredContacts(filtered);
  };

  // Toggle member selection
  const toggleMember = (contact) => {
    const isSelected = selectedMembers.some(
      (m) => m.phoneNumber === contact.firstPhone,
    );

    if (isSelected) {
      setSelectedMembers((prev) =>
        prev.filter((m) => m.phoneNumber !== contact.firstPhone),
      );
    } else {
      // Enforce member limit (4 others + creator = 5)
      if (selectedMembers.length >= 4) {
        Alert.alert("Limit Reached", "A group can have a maximum of 5 members.");
        return;
      }

      setSelectedMembers((prev) => [
        ...prev,
        {
          name: contact.name,
          phoneNumber: contact.firstPhone,
          contactId: contact.id,
          status: 'pending', // Initial invitation status
        },
      ]);
    }
  };

  // Pick group image
  const handlePickImage = async () => {
    try {
      // Request media library permissions first
      const { status } =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Permission Required",
          "Please allow access to your photo library.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"], // ✅ Fix 2: correct API
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled) {
        setGroupImage(result.assets[0].uri); // ✅ Fix 2: correct assets API
      }
    } catch (error) {
      console.error("[NewGroupV2] Image picker error:", error);
      Alert.alert("Error", "Failed to pick image");
    }
  };

  // Create group
  const handleCreateGroup = async () => {
    // Validation
    if (!groupName.trim()) {
      Alert.alert("Error", "Please enter a group name");
      return;
    }

    if (groupName.trim().length < 5) {
      Alert.alert("Error", "Group name must be at least 5 characters");
      return;
    }

    if (selectedMembers.length === 0) {
      Alert.alert("Error", "Please select at least one member");
      return;
    }

    setIsCreating(true);

    try {
      // 1. Get user's nickname from SecureStore
      const nickname = await SecureStore.getItemAsync("locksy_nickname") || "Admin";

      // 2. Upload group image if exists
      let avatarUrl = null;
      if (groupImage) {
        try {
          console.log("[NewGroupV2] 📤 Uploading group logo...");
          const serverUrl = connectionManager.getServerUrl();
          const uploadResponse = await FileSystem.uploadAsync(
            `${serverUrl}/upload`,
            groupImage,
            {
              fieldName: 'file',
              httpMethod: 'POST',
              uploadType: FileSystem.FileSystemUploadType.MULTIPART,
            }
          );

          if (uploadResponse.status === 200) {
            const result = JSON.parse(uploadResponse.body);
            avatarUrl = result.url;
            console.log("[NewGroupV2] ✅ Group logo uploaded:", avatarUrl);
          } else {
            console.warn("[NewGroupV2] Upload failed:", uploadResponse.status);
          }
        } catch (uploadErr) {
          console.error("[NewGroupV2] Logo upload error:", uploadErr);
        }
      }

      const normalizedUserPhone = normalizePhoneNumber(userPhoneNumber);
      const newGroupData = {
        name: groupName.trim(),
        description: description.trim() || null,
        avatar: avatarUrl || null, // Use the uploaded URL or null
        adminPhone: normalizedUserPhone,
        members: [
          {
            name: nickname, // Use real nickname
            phoneNumber: normalizedUserPhone,
            isAdmin: true,
            status: 'accepted',
          },
          ...selectedMembers,
        ],
        createdAt: new Date().getTime(),
        createdBy: normalizedUserPhone,
      };

      // Save to local storage
      const savedGroup = await EnhancedStorageService.saveGroup(newGroupData);

      // Broadcast to all members via socket
      try {
        await connectionManager.createGroup(savedGroup);
        console.log("[NewGroupV2] Group broadcasted to members");
      } catch (syncError) {
        console.warn("[NewGroupV2] Could not broadcast group (might be offline):", syncError);
        // We still continue since it's saved locally
      }

      Alert.alert(
        "Success",
        `Group "${groupName}" created! Members will see it when they open the app.`,
        [
          {
            text: "OK",
            onPress: () => {
              navigation.goBack();
            },
          },
        ],
      );
    } catch (error) {
      console.error("[NewGroupV2] Create group error:", error);
      Alert.alert("Error", "Failed to create group. Please try again.");
    } finally {
      setIsCreating(false);
    }
  };

  const renderContactItem = ({ item }) => {
    const isSelected = selectedMembers.some(
      (m) => m.phoneNumber === item.firstPhone,
    );

    return (
      <TouchableOpacity
        style={[styles.contactItem, isSelected && styles.contactItemSelected]}
        onPress={() => toggleMember(item)}
        activeOpacity={0.7}
      >
        <View style={styles.contactAvatar}>
          <Text style={styles.contactAvatarText}>
            {item.name.charAt(0).toUpperCase()}
          </Text>
        </View>

        <View style={styles.contactInfo}>
          <Text style={styles.contactName} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.contactPhone} numberOfLines={1}>
            {item.firstPhone}
          </Text>
        </View>

        <View style={[styles.checkbox, isSelected && styles.checkboxSelected]}>
          {isSelected && (
            <Ionicons name="checkmark" size={16} color="#FFFFFF" />
          )}
        </View>
      </TouchableOpacity>
    );
  };

  if (showContactPicker) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

        {/* Header */}
        <View style={styles.pickerHeader}>
          <TouchableOpacity
            onPress={() => setShowContactPicker(false)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="chevron-back" size={28} color="#2563EB" />
          </TouchableOpacity>

          <Text style={styles.pickerTitle}>Select Members</Text>

          <View style={{ width: 28 }} />
        </View>

        {/* Search */}
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={20} color="#95A5A6" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search contacts..."
            placeholderTextColor="#95A5A6"
            value={searchQuery}
            onChangeText={handleSearchContacts}
          />
        </View>

        {/* Selected Members */}
        {selectedMembers.length > 0 && (
          <View style={styles.selectedMembersContainer}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.selectedMembersList}
            >
              {selectedMembers.map((member) => (
                <View key={member.phoneNumber} style={styles.selectedMemberTag}>
                  <Text style={styles.selectedMemberName} numberOfLines={1}>
                    {member.name}
                  </Text>
                  <TouchableOpacity
                    onPress={() =>
                      toggleMember({
                        firstPhone: member.phoneNumber,
                        name: member.name,
                      })
                    }
                  >
                    <Ionicons name="close" size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Contacts List */}
        {loadingContacts ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#2563EB" />
          </View>
        ) : !hasPermission ? (
          <View style={styles.noPermissionContainer}>
            <Ionicons name="lock-closed" size={60} color="#BDC3C7" />
            <Text style={styles.noPermissionText}>
              Contacts permission required
            </Text>
            <TouchableOpacity
              style={styles.permissionButton}
              onPress={requestContactsPermission}
            >
              <Text style={styles.permissionButtonText}>Grant Permission</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={filteredContacts}
            renderItem={renderContactItem}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.contactsList}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No contacts found</Text>
              </View>
            }
          />
        )}

        {/* Done Button */}
        {selectedMembers.length > 0 && (
          <View style={styles.pickerFooter}>
            <TouchableOpacity
              style={styles.doneButton}
              onPress={() => setShowContactPicker(false)}
            >
              <Text style={styles.doneButtonText}>
                Done ({selectedMembers.length})
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="chevron-back" size={28} color="#2563EB" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>New Group</Text>
            <View style={{ width: 28 }} />
          </View>

          {/* Group Image */}
          <TouchableOpacity
            style={styles.imageContainer}
            onPress={handlePickImage}
          >
            {groupImage ? (
              <Text style={styles.imageText}>📷 Change Image</Text>
            ) : (
              <>
                <Ionicons name="image" size={40} color="#95A5A6" />
                <Text style={styles.imageHelpText}>Add Group Photo</Text>
              </>
            )}
          </TouchableOpacity>

          {/* Group Name */}
          <View style={styles.formGroup}>
            <Text style={styles.label}>Group Name *</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter group name"
              placeholderTextColor="#95A5A6"
              value={groupName}
              onChangeText={setGroupName}
              maxLength={100}
            />
            <Text style={styles.charCount}>{groupName.length}/100</Text>
          </View>

          {/* Description */}
          <View style={styles.formGroup}>
            <Text style={styles.label}>Description (Optional)</Text>
            <TextInput
              style={[styles.input, styles.textAreaInput]}
              placeholder="Add a description..."
              placeholderTextColor="#95A5A6"
              value={description}
              onChangeText={setDescription}
              maxLength={250}
              multiline
              numberOfLines={3}
            />
            <Text style={styles.charCount}>{description.length}/250</Text>
          </View>

          {/* Members Section */}
          <View style={styles.formGroup}>
            <View style={styles.membersHeader}>
              <Text style={styles.label}>
                Members ({selectedMembers.length})
              </Text>
              <TouchableOpacity
                style={styles.addMembersButton}
                onPress={() => setShowContactPicker(true)}
              >
                <Ionicons name="add-circle" size={20} color="#2563EB" />
                <Text style={styles.addMembersText}>Add from Contacts</Text>
              </TouchableOpacity>
            </View>

            {/* Selected Members List */}
            {selectedMembers.length > 0 && (
              <View style={styles.selectedMembersBox}>
                {selectedMembers.map((member) => (
                  <View key={member.phoneNumber} style={styles.memberItem}>
                    <View style={styles.memberInfo}>
                      <Text style={styles.memberName}>{member.name}</Text>
                      <Text style={styles.memberPhone}>
                        {member.phoneNumber}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() =>
                        toggleMember({
                          firstPhone: member.phoneNumber,
                          name: member.name,
                        })
                      }
                    >
                      <Ionicons name="close-circle" size={20} color="#E74C3C" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            {selectedMembers.length === 0 && (
              <View style={styles.noMembersBox}>
                <Ionicons name="people-outline" size={40} color="#BDC3C7" />
                <Text style={styles.noMembersText}>No members selected</Text>
                <Text style={styles.noMembersSubtext}>
                  Add at least one member to create a group
                </Text>
              </View>
            )}
          </View>

          {/* Info Box */}
          <View style={styles.infoBox}>
            <Ionicons name="information-circle" size={20} color="#3498DB" />
            <Text style={styles.infoText}>
              Members will automatically see this group when they open Locksy
              and check their contacts.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Create Button */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={[
            styles.createButton,
            (!groupName.trim() || selectedMembers.length === 0 || isCreating) &&
            styles.createButtonDisabled,
          ]}
          onPress={handleCreateGroup}
          disabled={
            !groupName.trim() || selectedMembers.length === 0 || isCreating
          }
        >
          {isCreating ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="checkmark" size={20} color="#FFFFFF" />
              <Text style={styles.createButtonText}>Create Group</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F7F9FC",
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 100,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 16,
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: "#2C3E50",
  },
  imageContainer: {
    height: 120,
    borderRadius: 12,
    backgroundColor: "#E8EEF1",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 24,
    borderWidth: 2,
    borderColor: "#DDE3E8",
    borderStyle: "dashed",
  },
  imageText: {
    fontSize: 16,
    color: "#2563EB",
    fontWeight: "600",
  },
  imageHelpText: {
    fontSize: 13,
    color: "#95A5A6",
    marginTop: 8,
  },
  formGroup: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: "#2C3E50",
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: "#DDE3E8",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    color: "#2C3E50",
    backgroundColor: "#FFFFFF",
  },
  textAreaInput: {
    textAlignVertical: "top",
    paddingTop: 11,
    minHeight: 80,
  },
  charCount: {
    fontSize: 11,
    color: "#95A5A6",
    marginTop: 4,
  },
  membersHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  addMembersButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#EBF4FF",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    gap: 6,
  },
  addMembersText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#2563EB",
  },
  selectedMembersBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#E8EEF1",
  },
  memberItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F0F3F6",
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    fontSize: 14,
    fontWeight: "600",
    color: "#2C3E50",
    marginBottom: 2,
  },
  memberPhone: {
    fontSize: 12,
    color: "#95A5A6",
  },
  noMembersBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    paddingVertical: 32,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E8EEF1",
  },
  noMembersText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#7F8C8D",
    marginTop: 12,
  },
  noMembersSubtext: {
    fontSize: 12,
    color: "#95A5A6",
    marginTop: 4,
    textAlign: "center",
  },
  infoBox: {
    backgroundColor: "#EBF8FF",
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    flexDirection: "row",
    gap: 12,
    marginTop: 12,
  },
  infoText: {
    fontSize: 12,
    color: "#1A5490",
    flex: 1,
    lineHeight: 18,
  },
  footer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E8EEF1",
  },
  createButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#2563EB",
    paddingVertical: 14,
    borderRadius: 10,
    gap: 8,
  },
  createButtonDisabled: {
    backgroundColor: "#BDC3C7",
    opacity: 0.6,
  },
  createButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },

  // Contact Picker Styles
  pickerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#E8EEF1",
  },
  pickerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#2C3E50",
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginVertical: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#F0F3F6",
    borderRadius: 20,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: "#2C3E50",
  },
  selectedMembersContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E8EEF1",
  },
  selectedMembersList: {
    gap: 8,
  },
  selectedMemberTag: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#2563EB",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    gap: 6,
  },
  selectedMemberName: {
    fontSize: 12,
    fontWeight: "600",
    color: "#FFFFFF",
    maxWidth: 100,
  },
  contactsList: {
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  contactItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginHorizontal: 8,
    marginVertical: 4,
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E8EEF1",
  },
  contactItemSelected: {
    backgroundColor: "#EBF4FF",
    borderColor: "#2563EB",
  },
  contactAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#2563EB",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  contactAvatarText: {
    fontSize: 18,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  contactInfo: {
    flex: 1,
  },
  contactName: {
    fontSize: 14,
    fontWeight: "600",
    color: "#2C3E50",
    marginBottom: 2,
  },
  contactPhone: {
    fontSize: 12,
    color: "#95A5A6",
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#DDE3E8",
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 12,
  },
  checkboxSelected: {
    backgroundColor: "#2563EB",
    borderColor: "#2563EB",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  noPermissionContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  noPermissionText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#7F8C8D",
    marginTop: 12,
  },
  permissionButton: {
    marginTop: 20,
    backgroundColor: "#2563EB",
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 10,
  },
  permissionButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  emptyContainer: {
    paddingVertical: 32,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyText: {
    fontSize: 14,
    color: "#95A5A6",
  },
  pickerFooter: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E8EEF1",
  },
  doneButton: {
    backgroundColor: "#2563EB",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  doneButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});

export default NewGroupScreenV2;
