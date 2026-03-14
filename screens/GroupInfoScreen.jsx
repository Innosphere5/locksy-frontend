
import React, { useState, useEffect, useCallback } from "react";
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    Image,
    Alert,
    ActivityIndicator,
    FlatList,
    Platform
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import * as ImagePicker from "expo-image-picker";
import AsyncStorage from "@react-native-async-storage/async-storage";
import EnhancedStorageService from "../utils/storageEnhanced";
import connectionManager from "../utils/connectionManager";
import socketService from "../utils/socketService";
import * as FileSystem from "expo-file-system/legacy";

const GroupInfoScreen = ({ navigation, route }) => {
    const { groupId } = route.params;

    const [group, setGroup] = useState(null);
    const [currentUserPhone, setCurrentUserPhone] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadGroupDetails();
        loadUserPhone();

        // Listen for group updates
        const unsubscribe = connectionManager.on("group_updated", (data) => {
            if (data.group && data.group.id === groupId) {
                setGroup(data.group);
            }
        });

        return () => unsubscribe();
    }, [groupId]);

    const loadUserPhone = async () => {
        const phone = await AsyncStorage.getItem("userPhoneNumber");
        // Normalize the phone number using connectionManager
        const normalizedPhone = connectionManager.getPhoneNumber() || (phone ? socketService.normalizePhoneNumber(phone) : null) || phone;
        setCurrentUserPhone(normalizedPhone);
    };

    const loadGroupDetails = async () => {
        try {
            setLoading(true);
            const groups = await EnhancedStorageService.getGroups();
            const foundGroup = groups.find((g) => g.id === groupId);
            if (foundGroup) {
                setGroup(foundGroup);
            } else {
                Alert.alert("Error", "Group not found");
                navigation.goBack();
            }
        } catch (error) {
            console.error("[GroupInfo] Error loading group:", error);
        } finally {
            setLoading(false);
        }
    };

    const isAdmin = group?.adminPhone === currentUserPhone;

    const resolveGroupAvatarUri = useCallback((avatar) => {
        if (!avatar || typeof avatar !== "string") return null;
        if (avatar.startsWith("file://")) return avatar;
        if (avatar.startsWith("http://") || avatar.startsWith("https://")) return avatar;
        if (avatar.startsWith("/")) return `${connectionManager.getServerUrl()}${avatar}`;
        return avatar;
    }, []);

    const handleRemoveMember = async (memberPhone) => {
        if (!isAdmin) {
            Alert.alert("Error", "Only admins can remove members");
            return;
        }

        if (memberPhone === currentUserPhone) {
            Alert.alert("Error", "You cannot remove yourself. Use 'Leave Group' instead.");
            return;
        }

        Alert.alert(
            "Remove Member",
            `Are you sure you want to remove this member?`,
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Remove",
                    style: "destructive",
                    onPress: async () => {
                        try {
                            const updatedMembers = group.members.filter(
                                (m) => m.phoneNumber !== memberPhone
                            );
                            const updatedGroup = { ...group, members: updatedMembers };

                            // 1. Save locally
                            await EnhancedStorageService.saveGroup(updatedGroup);
                            setGroup(updatedGroup);

                            // 2. Broadcast via socket
                            await connectionManager.updateGroupMembers(updatedGroup);

                            Alert.alert("Success", "Member removed successfully");
                        } catch (error) {
                            console.error("[GroupInfo] Error removing member:", error);
                            Alert.alert("Error", "Failed to remove member");
                        }
                    },
                },
            ]
        );
    };

    const handleAddMember = () => {
        if (!isAdmin) {
            Alert.alert("Error", "Only admins can add members");
            return;
        }
        // Navigate to ContactPicker with a callback to add selected contacts
        navigation.navigate("ContactPicker", {
            onSelectContacts: async (newContacts) => {
                try {
                    // Filter out already present members
                    const currentPhones = group.members.map(m => m.phoneNumber);
                    const uniqueNewContacts = newContacts.filter(c => !currentPhones.includes(c.phoneNumber));

                    if (uniqueNewContacts.length === 0) return;

                    const updatedMembers = [...group.members, ...uniqueNewContacts];
                    const updatedGroup = { ...group, members: updatedMembers };

                    // 1. Save locally
                    await EnhancedStorageService.saveGroup(updatedGroup);
                    setGroup(updatedGroup);

                    // 2. Broadcast via socket
                    await connectionManager.updateGroupMembers(updatedGroup);
                } catch (err) {
                    console.error("[GroupInfo] Add member error:", err);
                }
            }
        });
    };

  const handleLeaveGroup = () => {
    Alert.alert(
      "Leave Group",
      "Are you sure you want to leave this group?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Leave",
          style: "destructive",
          onPress: async () => {
            try {
              setLoading(true);
              await connectionManager.leaveGroup(groupId);
              setLoading(false);
              navigation.reset({
                index: 0,
                routes: [{ name: "MainTabs" }],
              });
            } catch (err) {
              setLoading(false);
              console.error("[GroupInfo] Leave group error:", err);
              Alert.alert("Error", "Failed to leave group");
            }
          },
        },
      ]
    );
  };

  const handleDeleteGroup = () => {
    if (!isAdmin) return;

    Alert.alert(
      "Delete Group",
      "Are you sure you want to permanently delete this group for everyone?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              setLoading(true);
              await connectionManager.deleteGroup(groupId);
              setLoading(false);
              navigation.reset({
                index: 0,
                routes: [{ name: "MainTabs" }],
              });
            } catch (err) {
              setLoading(false);
              console.error("[GroupInfo] Delete group error:", err);
              Alert.alert("Error", "Failed to delete group");
            }
          },
        },
      ]
    );
  };

  const handleChangeGroupIcon = async () => {
        if (!isAdmin) return;

        try {
            const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (status !== 'granted') {
                Alert.alert("Permission Denied", "We need access to your photo library to change the group icon.");
                return;
            }

            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ["images"],
                allowsEditing: true,
                aspect: [1, 1],
                quality: 0.5,
            });

            if (!result.canceled && result.assets && result.assets.length > 0) {
                const newIconUri = result.assets[0].uri;
                let avatarUrl = null;
                try {
                    const serverUrl = connectionManager.getServerUrl();
                    const uploadResponse = await FileSystem.uploadAsync(
                        `${serverUrl}/upload`,
                        newIconUri,
                        {
                            fieldName: "file",
                            httpMethod: "POST",
                            uploadType: FileSystem.FileSystemUploadType.MULTIPART,
                        }
                    );
                    if (uploadResponse.status === 200) {
                        const body = JSON.parse(uploadResponse.body);
                        avatarUrl = body.url || null; // path-only like /uploads/...
                    }
                } catch (uploadErr) {
                    console.error("[GroupInfo] Icon upload failed:", uploadErr);
                }

                if (!avatarUrl) {
                    Alert.alert("Upload Error", "Could not upload the new group icon. Please try again.");
                    return;
                }

                const updatedGroup = { ...group, avatar: avatarUrl };

                // 1. Save locally
                await EnhancedStorageService.updateGroup(groupId, { avatar: avatarUrl });
                setGroup(updatedGroup);

                // 2. Broadcast via socket
                await connectionManager.updateGroupMembers(updatedGroup);
            }
        } catch (err) {
            console.error("[GroupInfo] Change icon error:", err);
            Alert.alert("Error", "Failed to change group icon");
        }
    };

    const renderMember = ({ item }) => {
        const isSelf = item.phoneNumber === currentUserPhone;
        const isMemberAdmin = item.phoneNumber === group.adminPhone;

        return (
            <View style={styles.memberItem}>
                <View style={styles.memberAvatar}>
                    <Text style={styles.memberAvatarText}>
                        {item.name?.charAt(0) || "?"}
                    </Text>
                </View>
                <View style={styles.memberInfo}>
                    <Text style={styles.memberName}>{isSelf ? "You" : item.name}</Text>
                    <Text style={styles.memberPhone}>{item.phoneNumber}</Text>
                </View>
                {isMemberAdmin && (
                    <View style={styles.adminBadge}>
                        <Text style={styles.adminBadgeText}>Admin</Text>
                    </View>
                )}
                {isAdmin && !isSelf && (
                    <TouchableOpacity
                        onPress={() => handleRemoveMember(item.phoneNumber)}
                        style={styles.removeButton}
                    >
                        <Ionicons name="person-remove" size={20} color="#ef4444" />
                    </TouchableOpacity>
                )}
            </View>
        );
    };

    if (loading || !group) {
        return (
            <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#2563eb" />
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.backButton}
                    onPress={() => navigation.goBack()}
                >
                    <Ionicons name="arrow-back" size={24} color="#111827" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Group Info</Text>
            </View>

            <ScrollView contentContainerStyle={styles.scrollContent}>
                <View style={styles.groupHero}>
                    <TouchableOpacity
                        onPress={handleChangeGroupIcon}
                        disabled={!isAdmin}
                        activeOpacity={isAdmin ? 0.7 : 1}
                    >
                        {resolveGroupAvatarUri(group.avatar) ? (
                            <Image source={{ uri: resolveGroupAvatarUri(group.avatar) }} style={styles.heroAvatar} />
                        ) : (
                            <View style={[styles.heroAvatar, styles.heroAvatarPlaceholder, { backgroundColor: group.color || '#2563eb' }]}>
                                <Text style={styles.heroAvatarText}>
                                    {group.avatar && group.avatar.length <= 2 ? group.avatar : EnhancedStorageService.getGroupInitials(group.name)}
                                </Text>
                            </View>
                        )}
                        {isAdmin && (
                            <View style={styles.editIconBadge}>
                                <Ionicons name="camera" size={16} color="#ffffff" />
                            </View>
                        )}
                    </TouchableOpacity>
                    <Text style={styles.groupNameHero}>{group.name}</Text>
                    <Text style={styles.memberCount}>
                        Group · {group.members.length} members
                    </Text>
                </View>

                {group.description && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>Description</Text>
                        <Text style={styles.descriptionText}>{group.description}</Text>
                    </View>
                )}

                <View style={[styles.section, { flex: 1 }]}>
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>
                            {group.members.length} Members
                        </Text>
                        {isAdmin && (
                            <TouchableOpacity
                                onPress={handleAddMember}
                                style={styles.addButton}
                            >
                                <Ionicons name="person-add" size={20} color="#2563eb" />
                                <Text style={styles.addButtonText}>Add</Text>
                            </TouchableOpacity>
                        )}
                    </View>

                    <FlatList
                        data={group.members}
                        renderItem={renderMember}
                        keyExtractor={(item) => item.phoneNumber}
                        scrollEnabled={false}
                        contentContainerStyle={styles.membersList}
                    />
                </View>

                <View style={styles.dangerSection}>
                    <TouchableOpacity
                        style={styles.dangerButton}
                        onPress={handleLeaveGroup}
                    >
                        <Ionicons name="log-out-outline" size={22} color="#ef4444" />
                        <Text style={styles.dangerButtonText}>Leave Group</Text>
                    </TouchableOpacity>

                    {isAdmin && (
                        <TouchableOpacity
                            style={[styles.dangerButton, { marginTop: 12 }]}
                            onPress={handleDeleteGroup}
                        >
                            <Ionicons name="trash-outline" size={22} color="#ef4444" />
                            <Text style={styles.dangerButtonText}>Delete Group</Text>
                        </TouchableOpacity>
                    )}
                </View>
            </ScrollView>
        </View>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: "#f9fafb" },
    loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
    header: {
        flexDirection: "row",
        alignItems: "center",
        paddingTop: Platform.OS === "ios" ? 50 : 20,
        paddingHorizontal: 16,
        paddingBottom: 12,
        backgroundColor: "#ffffff",
        borderBottomWidth: 1,
        borderBottomColor: "#e5e7eb",
    },
    backButton: { padding: 4, marginRight: 12 },
    headerTitle: { fontSize: 18, fontWeight: "700", color: "#111827" },
    scrollContent: { paddingBottom: 40 },
    groupHero: {
        backgroundColor: "#ffffff",
        padding: 24,
        alignItems: "center",
        borderBottomWidth: 1,
        borderBottomColor: "#e5e7eb",
    },
    heroAvatar: {
        width: 100,
        height: 100,
        borderRadius: 50,
        marginBottom: 16,
    },
    heroAvatarPlaceholder: {
        backgroundColor: "#2563eb",
        justifyContent: "center",
        alignItems: "center",
    },
    heroAvatarText: { fontSize: 36, fontWeight: "bold", color: "#ffffff" },
    editIconBadge: {
        position: 'absolute',
        right: 0,
        bottom: 16,
        backgroundColor: '#2563eb',
        width: 30,
        height: 30,
        borderRadius: 15,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 2,
        borderColor: '#ffffff',
    },
    groupNameHero: { fontSize: 22, fontWeight: "700", color: "#111827", marginBottom: 4 },
    memberCount: { fontSize: 14, color: "#6b7280" },
    section: {
        backgroundColor: "#ffffff",
        marginTop: 12,
        padding: 16,
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: "#e5e7eb",
    },
    sectionHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 12,
    },
    sectionTitle: { fontSize: 14, fontWeight: "600", color: "#6b7280", textTransform: "uppercase" },
    descriptionText: { fontSize: 16, color: "#111827", lineHeight: 22 },
    membersList: { gap: 12 },
    memberItem: {
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 8,
    },
    memberAvatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: "#f3f4f6",
        justifyContent: "center",
        alignItems: "center",
        marginRight: 12,
    },
    memberAvatarText: { fontSize: 16, fontWeight: "600", color: "#4b5563" },
    memberInfo: { flex: 1 },
    memberName: { fontSize: 16, fontWeight: "600", color: "#111827" },
    memberPhone: { fontSize: 13, color: "#6b7280" },
    adminBadge: {
        paddingHorizontal: 8,
        paddingVertical: 2,
        backgroundColor: "#eff6ff",
        borderRadius: 4,
        borderWidth: 1,
        borderColor: "#bfdbfe",
        marginRight: 12,
    },
    adminBadgeText: { fontSize: 11, fontWeight: "700", color: "#2563eb" },
    removeButton: { padding: 8 },
    addButton: { flexDirection: "row", alignItems: "center", gap: 4 },
    addButtonText: { fontSize: 14, fontWeight: "600", color: "#2563eb" },
    dangerSection: {
        marginTop: 24,
        paddingHorizontal: 16,
        paddingBottom: 40,
    },
    dangerButton: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#ffffff",
        paddingVertical: 14,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: "#fee2e2",
        gap: 8,
    },
    dangerButtonText: {
        fontSize: 16,
        fontWeight: "600",
        color: "#ef4444",
    },
});

export default GroupInfoScreen;
