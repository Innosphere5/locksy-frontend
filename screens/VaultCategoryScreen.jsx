import React, { useState, useEffect } from "react";
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    StatusBar,
    FlatList,
    Image,
    Platform,
    Alert,
    Modal,
    ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { VideoView, useVideoPlayer } from "expo-video";
import EnhancedStorageService from "../utils/storageEnhanced";
import { getVaultMedia } from "../utils/mediaCache";
import chatListService from "../utils/chatListService";
import messageService from "../utils/messageService";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from 'expo-sharing';
import * as ScreenCapture from "expo-screen-capture";

const VaultCategoryScreen = ({ route, navigation }) => {
    ScreenCapture.usePreventScreenCapture();
    const { categoryType, categoryName } = route.params;
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [viewerMedia, setViewerMedia] = useState(null); // { uri, type }

    useEffect(() => {
        loadItems();
    }, []);

    const loadItems = async () => {
        try {
            setLoading(true);

            if (categoryType === 'chats') {
                // ── Chats ──────────────────────────────────────────────
                const vaultedGroups = await EnhancedStorageService.getVaultedGroups();
                const vaultedDirect = await chatListService.getVaultedChats();

                const combined = [
                    ...vaultedGroups.map(v => ({
                        id: v.id,
                        title: v.name,
                        subtitle: `Group • Vaulted on ${new Date(v.vaultedAt).toLocaleDateString()}`,
                        icon: 'people',
                        type: 'chat',
                        isGroup: true,
                        phoneNumber: v.phoneNumber || v.id,
                    })),
                    ...vaultedDirect.map(v => ({
                        id: v.id,
                        title: v.name,
                        subtitle: `Direct • Vaulted on ${new Date(v.vaultedAt).toLocaleDateString()}`,
                        icon: 'person',
                        type: 'chat',
                        isGroup: false,
                        phoneNumber: v.phoneNumber || v.id,
                    }))
                ].sort((a, b) => {
                    const dateA = new Date(a.subtitle.split('on ')[1]);
                    const dateB = new Date(b.subtitle.split('on ')[1]);
                    return dateB - dateA;
                });

                setItems(combined);

            } else {
                // ── Photos / Videos / Files ────────────────────────────
                const media = await getVaultMedia();

                // categoryType is 'photos' | 'videos' | 'files'
                const categoryItems = media[categoryType] || [];

                setItems(categoryItems.map(item => ({
                    id: item.name,
                    title: friendlyName(item.name),
                    subtitle: formatSize(item.size),
                    uri: item.uri,
                    // BUG FIX: item.type must match what handleItemPress checks
                    // Use categoryType directly so 'photos', 'videos', 'files' are consistent
                    type: categoryType,
                    mimeType: guessMime(item.name),
                })));
            }
        } catch (error) {
            console.error("[VaultCategory] Load error:", error);
        } finally {
            setLoading(false);
        }
    };

    // ── Helpers ──────────────────────────────────────────────────────────

    const friendlyName = (filename) => {
        // vault_1234567890_abc12.mp4  →  "Video 7890"
        const withoutPrefix = filename.replace(/^(vault_|media_)/, '');
        const parts = withoutPrefix.split('_');
        const ts = parts[0] ? parseInt(parts[0]) : null;
        if (ts && !isNaN(ts)) {
            return new Date(ts).toLocaleString();
        }
        return filename;
    };

    const formatSize = (bytes) => {
        if (!bytes || bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    const guessMime = (filename) => {
        const ext = filename.split('.').pop().toLowerCase();
        const map = {
            jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
            mp4: 'video/mp4', mov: 'video/mov',
            pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        };
        return map[ext] || 'application/octet-stream';
    };

    // ── Actions ──────────────────────────────────────────────────────────

    const handleItemPress = async (item) => {
        if (item.type === 'photos') {
            // ✅ Fixed: was checking 'photo' (singular) before
            setViewerMedia({ uri: item.uri, type: 'image' });

        } else if (item.type === 'videos') {
            // ✅ Fixed: was checking 'video' (singular) before
            setViewerMedia({ uri: item.uri, type: 'video' });

        } else if (item.type === 'files') {
            // ✅ Fixed: was checking 'file' (singular) before
            const canShare = await Sharing.isAvailableAsync();
            if (canShare) {
                await Sharing.shareAsync(item.uri, {
                    mimeType: item.mimeType,
                    dialogTitle: item.title,
                });
            } else {
                Alert.alert("Cannot Share", "Sharing is not available on this device.");
            }

        } else if (item.type === 'chat') {
            // Load actual messages for this vaulted chat
            try {
                const msgs = await messageService.getMessages(item.phoneNumber);
                if (!msgs || msgs.length === 0) {
                    Alert.alert("Vaulted Chat", `${item.title} — No messages stored locally.`);
                } else {
                    const preview = msgs.slice(-5).map(m =>
                        `[${new Date(m.timestamp).toLocaleTimeString()}] ${m.isSent ? 'You' : item.title}: ${m.text || '[media]'}`
                    ).join('\n');
                    Alert.alert(`${item.title} (last ${Math.min(5, msgs.length)} msgs)`, preview);
                }
            } catch (e) {
                Alert.alert("Vaulted Chat", "Could not load message history.");
            }
        }
    };

    const handleDelete = (item) => {
        Alert.alert(
            "Delete Permanently",
            "Are you sure you want to delete this item from the vault?",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Delete",
                    style: "destructive",
                    onPress: async () => {
                        try {
                            if (item.type === 'chat') {
                                if (item.isGroup) {
                                    await EnhancedStorageService.deleteGroup(item.id);
                                } else {
                                    await chatListService.removeChatContact(item.id);
                                }
                            } else {
                                // Delete the physical file
                                await FileSystem.deleteAsync(item.uri, { idempotent: true });
                            }
                            loadItems();
                        } catch (e) {
                            console.error("[VaultCategory] Delete error:", e);
                            Alert.alert("Error", "Could not delete this item.");
                        }
                    }
                }
            ]
        );
    };

    // ── Render ────────────────────────────────────────────────────────────

    const renderItem = ({ item }) => {
        if (categoryType === 'photos') {
            return (
                <TouchableOpacity
                    style={styles.photoContainer}
                    activeOpacity={0.8}
                    onPress={() => handleItemPress(item)}
                >
                    <Image source={{ uri: item.uri }} style={styles.photo} resizeMode="cover" />
                    <TouchableOpacity
                        style={styles.deleteIconOverlay}
                        onPress={() => handleDelete(item)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                        <Ionicons name="trash" size={14} color="#ffffff" />
                    </TouchableOpacity>
                </TouchableOpacity>
            );
        }

        return (
            <TouchableOpacity
                style={styles.listItem}
                activeOpacity={0.7}
                onPress={() => handleItemPress(item)}
            >
                <View style={[styles.itemIcon, { backgroundColor: getIconBg(item.type) }]}>
                    <Ionicons name={getIcon(item.type)} size={24} color={getIconColor(item.type)} />
                </View>
                <View style={styles.itemContent}>
                    <Text style={styles.itemTitle} numberOfLines={1}>{item.title}</Text>
                    <Text style={styles.itemSubtitle}>{item.subtitle}</Text>
                </View>
                <TouchableOpacity style={styles.deleteButton} onPress={() => handleDelete(item)}>
                    <Ionicons name="trash-outline" size={20} color="#ef4444" />
                </TouchableOpacity>
            </TouchableOpacity>
        );
    };

    const getIcon = (type) => {
        switch (type) {
            case 'videos': return 'videocam';
            case 'chat': return 'chatbubbles';
            case 'photos': return 'image';
            default: return 'document-text'; // files
        }
    };

    const getIconBg = (type) => {
        switch (type) {
            case 'videos': return '#fce7f3';
            case 'chat': return '#fef3c7';
            case 'photos': return '#dbeafe';
            default: return '#d1fae5'; // files
        }
    };

    const getIconColor = (type) => {
        switch (type) {
            case 'videos': return '#db2777';
            case 'chat': return '#d97706';
            case 'photos': return '#2563eb';
            default: return '#059669'; // files
        }
    };

    // ── UI ────────────────────────────────────────────────────────────────

    return (
        <View style={styles.container}>
            <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

            <View style={styles.header}>
                <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
                    <Ionicons name="arrow-back" size={24} color="#111827" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>{categoryName}</Text>
                <View style={{ width: 40 }} />
            </View>

            {loading ? (
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color="#2563eb" />
                    <Text style={styles.loadingText}>Loading vault...</Text>
                </View>
            ) : items.length === 0 ? (
                <View style={styles.emptyContainer}>
                    <Ionicons name="lock-closed-outline" size={64} color="#d1d5db" />
                    <Text style={styles.emptyText}>No items in this category</Text>
                    <Text style={styles.emptySubtext}>
                        {categoryType === 'chats'
                            ? 'Vault a chat from the chat list to see it here.'
                            : 'Media sent/received in chats will appear here automatically.'}
                    </Text>
                </View>
            ) : (
                <FlatList
                    data={items}
                    renderItem={renderItem}
                    keyExtractor={item => item.id}
                    numColumns={categoryType === 'photos' ? 3 : 1}
                    key={categoryType === 'photos' ? 'grid' : 'list'} // force re-mount on numColumns change
                    contentContainerStyle={styles.listContent}
                    showsVerticalScrollIndicator={false}
                />
            )}

            {/* Full-screen Media Viewer */}
            <Modal
                visible={!!viewerMedia}
                transparent={false}
                animationType="fade"
                onRequestClose={() => setViewerMedia(null)}
            >
                <View style={styles.viewerContainer}>
                    <StatusBar barStyle="light-content" backgroundColor="#000000" />
                    <TouchableOpacity style={styles.viewerCloseButton} onPress={() => setViewerMedia(null)}>
                        <Ionicons name="close" size={30} color="#ffffff" />
                    </TouchableOpacity>

                    {viewerMedia?.type === 'image' ? (
                        <Image
                            source={{ uri: viewerMedia.uri }}
                            style={styles.viewerMedia}
                            resizeMode="contain"
                        />
                    ) : viewerMedia?.type === 'video' ? (
                        <VideoViewer uri={viewerMedia.uri} />
                    ) : null}
                </View>
            </Modal>
        </View>
    );
};

// ── VideoViewer sub-component ─────────────────────────────────────────────

const VideoViewer = ({ uri }) => {
    const player = useVideoPlayer(uri, (p) => {
        p.loop = false;
        p.play();
    });

    return (
        <VideoView
            player={player}
            style={styles.viewerMedia}
            contentFit="contain"
            nativeControls
        />
    );
};

// ── Styles ────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: "#f9fafb" },
    header: {
        paddingTop: Platform.OS === "ios" ? 60 : 40,
        paddingHorizontal: 16,
        paddingBottom: 16,
        backgroundColor: "#ffffff",
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottomWidth: 1,
        borderBottomColor: "#e5e7eb",
    },
    backButton: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
    headerTitle: { fontSize: 20, fontWeight: "700", color: "#111827" },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
    loadingText: { fontSize: 14, color: '#6b7280', fontWeight: '500' },
    listContent: { padding: 12 },
    photoContainer: {
        flex: 1 / 3,
        aspectRatio: 1,
        margin: 4,
        borderRadius: 8,
        overflow: 'hidden',
        backgroundColor: '#e5e7eb',
    },
    photo: { width: '100%', height: '100%' },
    deleteIconOverlay: {
        position: 'absolute', top: 4, right: 4,
        backgroundColor: 'rgba(0,0,0,0.55)',
        width: 24, height: 24, borderRadius: 12,
        justifyContent: 'center', alignItems: 'center',
    },
    listItem: {
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: '#ffffff', padding: 12,
        borderRadius: 12, marginBottom: 8,
        borderWidth: 1, borderColor: '#e5e7eb',
    },
    itemIcon: { width: 48, height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
    itemContent: { flex: 1 },
    itemTitle: { fontSize: 15, fontWeight: '600', color: '#111827', marginBottom: 3 },
    itemSubtitle: { fontSize: 12, color: '#6b7280' },
    deleteButton: { padding: 8 },
    emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 40, paddingBottom: 80 },
    emptyText: { marginTop: 16, fontSize: 16, color: '#374151', fontWeight: '600', textAlign: 'center' },
    emptySubtext: { marginTop: 8, fontSize: 13, color: '#9ca3af', textAlign: 'center', lineHeight: 20 },
    viewerContainer: { flex: 1, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center' },
    viewerCloseButton: {
        position: 'absolute',
        top: Platform.OS === 'ios' ? 60 : 40,
        right: 20, zIndex: 10, padding: 5,
        backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: 20,
    },
    viewerMedia: { width: '100%', height: '100%' },
});

export default VaultCategoryScreen;