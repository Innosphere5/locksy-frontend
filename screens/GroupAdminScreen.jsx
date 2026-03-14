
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
    Platform,
    StatusBar,
    TextInput,
    Dimensions
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import AsyncStorage from "@react-native-async-storage/async-storage";
import EnhancedStorageService from "../utils/storageEnhanced";
import connectionManager from "../utils/connectionManager";
import socketService from "../utils/socketService";
import * as FileSystem from "expo-file-system/legacy";

const { width } = Dimensions.get("window");

const GroupAdminScreen = ({ navigation, route }) => {
    const { groupId } = route.params;

    const [group, setGroup] = useState(null);
    const [currentUserPhone, setCurrentUserPhone] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isEditingName, setIsEditingName] = useState(false);
    const [newName, setNewName] = useState("");

    useEffect(() => {
        loadGroupDetails();
        loadUserPhone();

        // Listen for group updates
        const unsubscribe = connectionManager.on("group_updated", (data) => {
            if (data.group && data.group.id === groupId) {
                setGroup(data.group);
            }
        });

        const unsubscribeDeleted = connectionManager.on("group_deleted", (data) => {
            if (data.groupId === groupId) {
                Alert.alert("Group Deleted", "This group has been deleted by the admin.");
                navigation.navigate("MainTabs");
            }
        });

        return () => {
            unsubscribe();
            unsubscribeDeleted();
        };
    }, [groupId]);

    const loadUserPhone = async () => {
        const phone = await AsyncStorage.getItem("userPhoneNumber");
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
                setNewName(foundGroup.name);
            } else {
                Alert.alert("Error", "Group not found");
                navigation.goBack();
            }
        } catch (error) {
            console.error("[GroupAdmin] Error loading group:", error);
        } finally {
            setLoading(false);
        }
    };

    const isAdmin = group?.adminPhone === currentUserPhone;

    const handleRemoveMember = async (memberPhone, memberName) => {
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
            `Are you sure you want to remove ${memberName || memberPhone} from the group?`,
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
                            await EnhancedStorageService.updateGroup(groupId, { members: updatedMembers });
                            setGroup(updatedGroup);

                            // 2. Broadcast via socket
                            await connectionManager.updateGroupMembers(updatedGroup);

                            Alert.alert("Success", "Member removed successfully");
                        } catch (error) {
                            console.error("[GroupAdmin] Error removing member:", error);
                            Alert.alert("Error", "Failed to remove member");
                        }
                    },
                },
            ]
        );
    };

    const handleAddMember = () => {
        if (!isAdmin) {
            Alert.alert("Permission", "Only admins can add members to this group.");
            return;
        }

        if (group.members.length >= 5) {
            Alert.alert("Limit Reached", "Group member limit is 5 persons.");
            return;
        }

        navigation.navigate("ContactPicker", {
            onSelectContacts: async (newContacts) => {
                try {
                    const currentPhones = group.members.map(m => m.phoneNumber);
                    const uniqueNewContacts = newContacts.filter(c => !currentPhones.includes(c.phoneNumber));

                    if (uniqueNewContacts.length === 0) return;

                    // Re-verify limit with new additions
                    if (group.members.length + uniqueNewContacts.length > 5) {
                        Alert.alert("Limit Exceeded", "Adding these members would exceed the 5-person limit.");
                        return;
                    }

                    const updatedMembers = [...group.members, ...uniqueNewContacts];
                    const updatedGroup = { ...group, members: updatedMembers };

                    // 1. Save locally
                    await EnhancedStorageService.updateGroup(groupId, { members: updatedMembers });
                    setGroup(updatedGroup);

                    // 2. Broadcast via socket
                    await connectionManager.updateGroupMembers(updatedGroup);
                } catch (err) {
                    console.error("[GroupAdmin] Add member error:", err);
                }
            }
        });
    };

    const handleLeaveGroup = () => {
        Alert.alert(
            "Leave Group",
            "Are you sure you want to leave this group? You will no longer be able to see or send messages.",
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
                            navigation.navigate("MainTabs");
                        } catch (err) {
                            setLoading(false);
                            console.error("[GroupAdmin] Leave group error:", err);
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
            "Are you sure you want to permanently delete this group for all members? This action cannot be undone.",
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
                            navigation.navigate("MainTabs");
                        } catch (err) {
                            setLoading(false);
                            console.error("[GroupAdmin] Delete group error:", err);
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
                Alert.alert("Permission Denied", "Permission to access library is required to change group icon.");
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
                        avatarUrl = body.url || null;
                    }
                } catch (uploadErr) {
                    console.error("[GroupAdmin] Icon upload failed:", uploadErr);
                }

                if (!avatarUrl) {
                    Alert.alert("Upload Error", "Failed to upload new group icon.");
                    return;
                }

                const updatedGroup = { ...group, avatar: avatarUrl };
                await EnhancedStorageService.updateGroup(groupId, { avatar: avatarUrl });
                setGroup(updatedGroup);
                await connectionManager.updateGroupMembers(updatedGroup);
            }
        } catch (err) {
            console.error("[GroupAdmin] Change icon error:", err);
            Alert.alert("Error", "Failed to change group icon");
        }
    };

    const handleSaveGroupName = async () => {
        if (!isAdmin || !newName.trim() || newName === group.name) {
            setIsEditingName(false);
            return;
        }

        try {
            setLoading(true);
            const updatedGroup = { ...group, name: newName.trim() };
            
            // 1. Save locally
            await EnhancedStorageService.updateGroup(groupId, { name: newName.trim() });
            setGroup(updatedGroup);

            // 2. Broadcast via socket
            await connectionManager.updateGroupMembers(updatedGroup);
            
            setIsEditingName(false);
            Alert.alert("Success", "Group name updated successfully");
        } catch (err) {
            console.error("[GroupAdmin] Save name error:", err);
            Alert.alert("Error", "Failed to update group name");
        } finally {
            setLoading(false);
        }
    };

    const renderMember = ({ item }) => {
        const isSelf = item.phoneNumber === currentUserPhone;
        const isMemberAdmin = item.phoneNumber === group.adminPhone;

        return (
            <View style={styles.memberCard}>
                <View style={[styles.memberAvatar, { backgroundColor: EnhancedStorageService.getAvatarColor(item.phoneNumber) }]}>
                    <Text style={styles.memberAvatarText}>
                        {item.name?.charAt(0) || "?"}
                    </Text>
                </View>
                <View style={styles.memberInfo}>
                    <Text style={styles.memberName} numberOfLines={1}>{item.name} {isSelf && "(You)"}</Text>
                    <Text style={styles.memberPhone}>{item.phoneNumber}</Text>
                </View>
                <View style={styles.memberActions}>
                    {isMemberAdmin && (
                        <View style={styles.adminBadge}>
                            <Text style={styles.adminBadgeText}>Admin</Text>
                        </View>
                    )}
                    {isAdmin && !isSelf && (
                        <TouchableOpacity
                            onPress={() => handleRemoveMember(item.phoneNumber, item.name)}
                            style={styles.removeButton}
                        >
                            <Ionicons name="trash-outline" size={20} color="#ef4444" />
                        </TouchableOpacity>
                    )}
                </View>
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
            <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />
            
            {/* Premium Header/Hero */}
            <View style={styles.heroSection}>
                <View style={styles.headerRow}>
                    <TouchableOpacity
                        style={styles.headerButton}
                        onPress={() => navigation.goBack()}
                    >
                        <Ionicons name="chevron-back" size={28} color="#ffffff" />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Group Info</Text>
                    <View style={{ width: 44 }} />
                </View>

                <View style={styles.avatarMainContainer}>
                    <TouchableOpacity 
                        style={styles.avatarWrapper}
                        onPress={handleChangeGroupIcon}
                        disabled={!isAdmin}
                        activeOpacity={0.8}
                    >
                        {group.avatar ? (
                            <Image 
                                source={{ uri: group.avatar.startsWith('/') ? `${connectionManager.getServerUrl()}${group.avatar}` : group.avatar }} 
                                style={styles.mainAvatar} 
                            />
                        ) : (
                            <View style={[styles.mainAvatar, { backgroundColor: group.color || '#3b82f6' }]}>
                                <Text style={styles.mainAvatarText}>
                                    {EnhancedStorageService.getGroupInitials(group.name)}
                                </Text>
                            </View>
                        )}
                        {isAdmin && (
                            <View style={styles.cameraBadge}>
                                <Ionicons name="camera" size={18} color="#ffffff" />
                            </View>
                        )}
                    </TouchableOpacity>

                    {isEditingName && isAdmin ? (
                        <View style={styles.nameEditBox}>
                            <TextInput
                                style={styles.nameInput}
                                value={newName}
                                onChangeText={setNewName}
                                autoFocus
                                maxLength={30}
                                selectionColor="#ffffff"
                            />
                            <View style={styles.editActions}>
                                <TouchableOpacity onPress={handleSaveGroupName} style={styles.editActionBtn}>
                                    <Ionicons name="checkmark" size={24} color="#10b981" />
                                </TouchableOpacity>
                                <TouchableOpacity onPress={() => { setIsEditingName(false); setNewName(group.name); }} style={styles.editActionBtn}>
                                    <Ionicons name="close" size={24} color="#ef4444" />
                                </TouchableOpacity>
                            </View>
                        </View>
                    ) : (
                        <View style={styles.nameRow}>
                            <Text style={styles.groupNameText}>{group.name}</Text>
                            {isAdmin && (
                                <TouchableOpacity onPress={() => setIsEditingName(true)} style={styles.pencilBtn}>
                                    <Ionicons name="pencil" size={18} color="rgba(255,255,255,0.7)" />
                                </TouchableOpacity>
                            )}
                        </View>
                    )}
                    <Text style={styles.heroMemberCount}>{group.members.length} / 5 Members</Text>
                </View>
            </View>

            <ScrollView 
                contentContainerStyle={styles.scrollContent} 
                showsVerticalScrollIndicator={false}
            >
                {/* Spacer for overlapping hero */}
                <View style={{ height: 20 }} />

                {/* Members Section */}
                <View style={styles.contentCard}>
                    <View style={styles.cardHeader}>
                        <Text style={styles.cardTitle}>Group Members</Text>
                        {isAdmin && (
                            <TouchableOpacity
                                onPress={handleAddMember}
                                style={styles.addMemberBtn}
                                activeOpacity={0.7}
                            >
                                <Ionicons name="person-add" size={18} color="#2563eb" />
                                <Text style={styles.addMemberTxt}>Add</Text>
                            </TouchableOpacity>
                        )}
                    </View>

                    <FlatList
                        data={group.members}
                        renderItem={renderMember}
                        keyExtractor={(item) => item.phoneNumber}
                        scrollEnabled={false}
                        ItemSeparatorComponent={() => <View style={styles.separator} />}
                    />
                </View>

                {/* Actions Section */}
                <View style={styles.actionsContainer}>
                    <TouchableOpacity
                        style={[styles.premiumAction, styles.leaveAction]}
                        onPress={handleLeaveGroup}
                        activeOpacity={0.7}
                    >
                        <View style={[styles.actionIconBox, { backgroundColor: '#fee2e2' }]}>
                            <Ionicons name="log-out-outline" size={22} color="#ef4444" />
                        </View>
                        <Text style={[styles.actionText, { color: "#ef4444" }]}>Leave Group</Text>
                        <Ionicons name="chevron-forward" size={20} color="#ef4444" />
                    </TouchableOpacity>

                    {isAdmin && (
                        <TouchableOpacity
                            style={[styles.premiumAction, styles.deleteAction]}
                            onPress={handleDeleteGroup}
                            activeOpacity={0.7}
                        >
                            <View style={[styles.actionIconBox, { backgroundColor: '#fef2f2' }]}>
                                <Ionicons name="trash-outline" size={22} color="#dc2626" />
                            </View>
                            <Text style={[styles.actionText, { color: "#dc2626" }]}>Delete Group</Text>
                            <Ionicons name="chevron-forward" size={20} color="#dc2626" />
                        </TouchableOpacity>
                    )}
                </View>

                <View style={styles.footerContainer}>
                    <Text style={styles.footerText}>Only group admins can change settings or add/remove members.</Text>
                </View>
            </ScrollView>
        </View>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: "#f8fafc" },
    loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: '#ffffff' },
    
    // Hero Section
    heroSection: {
        backgroundColor: "#1e293b", // Deep slate for premium feel
        paddingTop: Platform.OS === "ios" ? 50 : 30,
        paddingBottom: 40,
        borderBottomLeftRadius: 30,
        borderBottomRightRadius: 30,
        elevation: 8,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
    },
    headerRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: 16,
        marginBottom: 20,
    },
    headerButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: "rgba(255,255,255,0.1)",
        justifyContent: "center",
        alignItems: "center",
    },
    headerTitle: { fontSize: 20, fontWeight: "700", color: "#ffffff" },
    
    avatarMainContainer: {
        alignItems: "center",
        marginTop: 10,
    },
    avatarWrapper: {
        position: 'relative',
        marginBottom: 20,
    },
    mainAvatar: {
        width: 130,
        height: 130,
        borderRadius: 65,
        borderWidth: 4,
        borderColor: "rgba(255,255,255,0.2)",
    },
    mainAvatarText: { fontSize: 48, fontWeight: "bold", color: "#ffffff" },
    cameraBadge: {
        position: 'absolute',
        right: 4,
        bottom: 4,
        backgroundColor: '#2563eb',
        width: 36,
        height: 36,
        borderRadius: 18,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 3,
        borderColor: '#1e293b',
    },
    nameRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 6,
    },
    groupNameText: { fontSize: 26, fontWeight: "800", color: "#ffffff", textAlign: 'center' },
    pencilBtn: { marginLeft: 10, padding: 5 },
    heroMemberCount: { fontSize: 16, color: "rgba(255,255,255,0.6)", fontWeight: "500" },
    
    // Name Edit UI
    nameEditBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.1)',
        borderRadius: 12,
        paddingHorizontal: 16,
        paddingVertical: 4,
        width: '85%',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.2)',
    },
    nameInput: {
        flex: 1,
        fontSize: 18,
        fontWeight: '600',
        color: '#ffffff',
        paddingVertical: 10,
    },
    editActions: { flexDirection: 'row', gap: 10 },
    editActionBtn: { padding: 4 },

    scrollContent: { paddingBottom: 100 },
    
    // Content Card
    contentCard: {
        backgroundColor: "#ffffff",
        marginHorizontal: 16,
        padding: 20,
        borderRadius: 24,
        elevation: 3,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 10,
    },
    cardHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 20,
    },
    cardTitle: { fontSize: 18, fontWeight: "700", color: "#1e293b" },
    addMemberBtn: {
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: '#eff6ff',
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 12,
        gap: 6,
    },
    addMemberTxt: { fontSize: 14, fontWeight: "700", color: "#2563eb" },
    
    // Member Item
    memberCard: {
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 12,
    },
    memberAvatar: {
        width: 52,
        height: 52,
        borderRadius: 26,
        justifyContent: "center",
        alignItems: "center",
    },
    memberAvatarText: { fontSize: 20, fontWeight: "bold", color: "#ffffff" },
    memberInfo: { flex: 1, marginLeft: 16 },
    memberName: { fontSize: 17, fontWeight: "600", color: "#1e293b" },
    memberPhone: { fontSize: 14, color: "#64748b", marginTop: 2 },
    memberActions: { flexDirection: 'row', alignItems: 'center' },
    adminBadge: {
        backgroundColor: "#e0f2fe",
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 8,
        marginRight: 8,
    },
    adminBadgeText: { fontSize: 12, fontWeight: "700", color: "#0369a1" },
    removeButton: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: "#fef2f2",
        justifyContent: "center",
        alignItems: "center",
    },
    separator: { height: 1, backgroundColor: "#f1f5f9" },

    // Actions Section
    actionsContainer: {
        marginTop: 24,
        paddingHorizontal: 16,
        gap: 12,
    },
    premiumAction: {
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: "#ffffff",
        padding: 16,
        borderRadius: 20,
        elevation: 2,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 5,
    },
    actionIconBox: {
        width: 44,
        height: 44,
        borderRadius: 12,
        justifyContent: "center",
        alignItems: "center",
        marginRight: 16,
    },
    actionText: { flex: 1, fontSize: 17, fontWeight: "700" },
    
    deleteAction: {
        borderWidth: 1,
        borderColor: "#fee2e2",
    },
    
    footerContainer: {
        marginTop: 30,
        paddingHorizontal: 30,
        alignItems: 'center',
    },
    footerText: {
        fontSize: 13,
        color: "#94a3b8",
        textAlign: 'center',
        lineHeight: 18,
    },
});

export default GroupAdminScreen;
