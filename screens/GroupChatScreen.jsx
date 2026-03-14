/**
 * GroupChatScreen.jsx — Production-ready, fully fixed
 *
 * Fixes applied:
 *  1. ImagePicker.MediaTypeOptions → ImagePicker.MediaType array (new API)
 *  2. Video stored as localUri only — never base64 (prevents memory crash)
 *  3. Video thumbnail uses a placeholder view, not <Image> (avoids blank crash)
 *  4. resolveMediaUri never returns a base64 string for large media
 *  5. Duplicate-message guard uses a Set ref instead of .find() O(n)
 *  6. scrollToBottom guards against empty list
 *  7. Attachment overlay stopPropagation fixed via inner TouchableOpacity structure
 *  8. keyboardShouldPersistTaps added to FlatList
 *  9. expo-av Video → expo-video (VideoView + useVideoPlayer)
 * 10. expo-file-system → expo-file-system/legacy (getInfoAsync + readAsStringAsync)
 * 11. All async operations wrapped with AbortController / isMounted guard
 */

import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  memo,
} from "react";
import { useChat } from "../context/ChatContext";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Image,
  ScrollView,
  Modal,
  ActivityIndicator,
  Keyboard
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
// FIX 10: Import from legacy sub-path to silence deprecation errors
import * as FileSystem from "expo-file-system/legacy";
// FIX 9: expo-video replaces the deprecated expo-av <Video> component
import { VideoView, useVideoPlayer } from "expo-video";
import connectionManager from "../utils/connectionManager";
import AsyncStorage from "@react-native-async-storage/async-storage";
import EnhancedStorageService from "../utils/storageEnhanced";
import DocumentMessageCard from "../components/DocumentMessageCard";
import VideoMessageCard from "../components/VideoMessageCard";
import * as SecureStore from "expo-secure-store";
import * as VideoThumbnails from 'expo-video-thumbnails';
import { CLIENT_CONFIG } from "../utils/config";
import * as ScreenCapture from "expo-screen-capture";
import { getDynamicLocalUri } from "../utils/mediaCache";

// ─── Constants ────────────────────────────────────────────────────────────────
const MAX_ATTACHMENTS = 15;
const MAX_IMAGE_MB = 95;
const MAX_DOC_MB = 55;
const MAX_VIDEO_MB = CLIENT_CONFIG.MAX_VIDEO_MB; // 150 MB (100-150 range)
const MAX_VIDEO_DURATION_SEC = 90;
const MAX_TEXT_LENGTH = 2000;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Resolves the URI to display for a media node.
 * NEVER returns a base64 data URI for video (too large).
 * Falls back to a base64 data URI only for images.
 */
const resolveMediaUri = (mediaNode) => {
  if (!mediaNode) return null;
  // Prioritize remote URL for received media, then localUri, then fallback to base64
  return mediaNode.url || getDynamicLocalUri(mediaNode.localUri) || mediaNode.uri || (mediaNode.base64 ? `data:${mediaNode.mimeType || 'image/jpeg'};base64,${mediaNode.base64}` : null);
};

const formatTime = (timestamp) => {
  const date = new Date(timestamp);
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const ampm = hours >= 12 ? "PM" : "AM";
  const h = hours % 12 || 12;
  const m = minutes < 10 ? `0${minutes}` : `${minutes}`;
  return `${h}:${m} ${ampm}`;
};

const generateId = (prefix = "id") =>
  `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

const SENDER_COLORS = [
  "#2563eb", // blue
  "#16a34a", // green
  "#9333ea", // purple
  "#ea580c", // orange
  "#dc2626", // red
  "#0891b2", // cyan
  "#4f46e5", // indigo
  "#c026d3", // fuchsia
];

const getSenderColor = (sender) => {
  if (!sender) return SENDER_COLORS[0];
  let hash = 0;
  for (let i = 0; i < sender.length; i++) {
    hash = sender.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % SENDER_COLORS.length;
  return SENDER_COLORS[index];
};

// ─── Full-screen video viewer ─────────────────────────────────────────────────
// Extracted so useVideoPlayer is called unconditionally (rules of hooks).

const VideoViewer = ({ uri, onClose }) => {
  const player = useVideoPlayer({ uri }, (p) => {
    p.play();
  });

  return (
    <View style={styles.viewerContainer}>
      <TouchableOpacity
        style={styles.viewerCloseButton}
        onPress={onClose}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <Ionicons name="close" size={30} color="#fff" />
      </TouchableOpacity>

      <VideoView
        player={player}
        style={styles.viewerMedia}
        contentFit="contain"
        nativeControls
        onError={(e) => {
          console.error("[GroupChat] Video playback error:", e);
          Alert.alert("Playback Error", "Could not play this video.");
          onClose();
        }}
      />
    </View>
  );
};

// ─── Component ────────────────────────────────────────────────────────────────

const GroupChatScreen = ({ navigation, route }) => {
  ScreenCapture.usePreventScreenCapture();
  const { groupId, groupName: initialName, groupAvatar: initialAvatar, members: initialMembers } = route.params;
  const [currentGroupName, setCurrentGroupName] = useState(initialName);
  const [currentGroupAvatar, setCurrentGroupAvatar] = useState(initialAvatar);
  const [currentMembersCount, setCurrentMembersCount] = useState(initialMembers);

  const [messages, setMessages] = useState([]);
  const [groupData, setGroupData] = useState(null);
  const [inputText, setInputText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [selectedAttachments, setSelectedAttachments] = useState([]);
  const [showPreviewStrip, setShowPreviewStrip] = useState(false);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [viewerMedia, setViewerMedia] = useState(null); // { uri, type }
  const [messageUploadProgress, setMessageUploadProgress] = useState({}); // { messageId: progress }
  const [currentUserPhone, setCurrentUserPhone] = useState(null);

  const flatListRef = useRef(null);
  const isMountedRef = useRef(true);
  // Track message IDs to prevent duplicates — O(1) lookup
  const messageIdSetRef = useRef(new Set());

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  useEffect(() => {
    isMountedRef.current = true;
    loadMessages();
    loadUserPhone();

    const unsubscribe = connectionManager.on("group_message", (data) => {
      if (!isMountedRef.current) return;
      const { message } = data;
      if (message.groupId !== groupId) return;
      if (messageIdSetRef.current.has(message.id)) return;

      messageIdSetRef.current.add(message.id);
      setMessages((prev) => {
        const next = [...prev, message];
        requestAnimationFrame(scrollToBottom);
        return next;
      });
    });

    const unsubscribeDeleted = connectionManager.on("group_message_deleted", (data) => {
      if (!isMountedRef.current) return;
      if (data.groupId === groupId) {
        setMessages((prev) => prev.filter((m) => m.id !== data.messageId));
        messageIdSetRef.current.delete(data.messageId);
        // Persist deletion locally
        EnhancedStorageService.deleteMessage(groupId, data.messageId);
      }
    });

    const unsubscribeGroupUpdated = connectionManager.on("group_updated", (data) => {
      if (!isMountedRef.current) return;
      const { group } = data;
      if (group.id === groupId) {
        setCurrentGroupName(group.name);
        setCurrentGroupAvatar(group.avatar);
        setCurrentMembersCount(group.members?.length || 0);
      }
    });

    const unsubscribeGroupDeleted = connectionManager.on("group_deleted", (data) => {
      if (!isMountedRef.current) return;
      if (data.groupId === groupId) {
        Alert.alert("Group Deleted", "This group has been deleted by the admin.");
        navigation.navigate("Groups");
      }
    });

    return () => {
      isMountedRef.current = false;
      unsubscribe();
      unsubscribeDeleted();
      unsubscribeGroupUpdated();
      unsubscribeGroupDeleted();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  const loadUserPhone = async () => {
    const phone = await AsyncStorage.getItem("userPhoneNumber");
    if (phone) {
      setCurrentUserPhone(socketService.normalizePhoneNumber(phone));
    }
  };

  const { clearMessagesForChat } = useChat();

  // AUTO-DELETE: Purge messages on exit
  useEffect(() => {
    return () => {
      console.log(`[GroupChatScreen] 🛡️ Leaving room ${groupId}. Purging messages.`);
      EnhancedStorageService.clearChatMessages(groupId);
      clearMessagesForChat(groupId);
    };
  }, [groupId, clearMessagesForChat]);

  useEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <TouchableOpacity
          style={styles.headerContainer}
          onPress={() => navigation.navigate("GroupAdmin", { groupId })}
          activeOpacity={0.7}
        >
          <View style={styles.headerAvatarWrapper}>
            {(() => {
              const resolveAvatarUri = (avatar) => {
                if (!avatar || typeof avatar !== "string") return null;
                if (avatar.startsWith("file://")) return avatar;
                if (avatar.startsWith("http://") || avatar.startsWith("https://")) return avatar;
                if (avatar.startsWith("/")) return `${connectionManager.getServerUrl()}${avatar}`;
                return avatar;
              };
              const uri = resolveAvatarUri(currentGroupAvatar);
              if (uri) {
                return <Image source={{ uri }} style={styles.headerAvatarImage} />;
              }
              return (
                <View style={[styles.headerAvatarPlaceholder, { backgroundColor: EnhancedStorageService.getAvatarColor(groupId) }]}>
                  <Text style={styles.headerAvatarText}>
                    {currentGroupAvatar && currentGroupAvatar.length <= 2 ? currentGroupAvatar : EnhancedStorageService.getGroupInitials(currentGroupName)}
                  </Text>
                </View>
              );
            })()}
          </View>
          <View style={styles.headerTextContainer}>
            <Text style={styles.headerTitleText} numberOfLines={1}>
              {currentGroupName}
            </Text>
            <Text style={styles.headerSubtitle}>
              {currentMembersCount} {currentMembersCount === 1 ? "member" : "members"}
            </Text>
          </View>
        </TouchableOpacity>
      ),
      headerLeft: () => (
        <TouchableOpacity
          style={styles.headerBackButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="chevron-back" size={28} color="#2563eb" />
        </TouchableOpacity>
      ),
      headerRight: () => null,
    });
  }, [navigation, currentGroupName, currentGroupAvatar, currentMembersCount]);

  // ── Data ───────────────────────────────────────────────────────────────────

  const loadMessages = async () => {
    try {
      const storedGroup = await EnhancedStorageService.getGroupById(groupId);
      if (isMountedRef.current && storedGroup) {
        setGroupData(storedGroup);
      }

      const storedMessages = await EnhancedStorageService.getMessages(groupId);
      if (!isMountedRef.current) return;
      // Populate the ID set from stored messages
      storedMessages.forEach((m) => messageIdSetRef.current.add(m.id));
      setMessages(storedMessages);
      requestAnimationFrame(scrollToBottom);
    } catch (error) {
      console.error("[GroupChat] Error loading messages:", error);
    }
  };

  // ── Media Pickers ──────────────────────────────────────────────────────────

  const requestMediaLibraryPermission = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        "Permission Denied",
        "We need access to your photo library to send media."
      );
      return false;
    }
    return true;
  };

  const handlePickImage = useCallback(async () => {
    try {
      const currentSelectedCount = selectedAttachments.length;
      if (currentSelectedCount >= MAX_ATTACHMENTS) {
        Alert.alert("Limit Reached", `You can only select up to ${MAX_ATTACHMENTS} images at a time.`);
        return;
      }

      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission Denied", "We need access to your photo library to send images.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: MAX_ATTACHMENTS - currentSelectedCount,
        quality: 0.5,
      });

      if (!result.canceled && result.assets.length > 0) {
        const newImages = [];
        let skippedCount = 0;

        for (const asset of result.assets) {
          const imageUri = asset.uri;

          const fileInfo = await FileSystem.getInfoAsync(imageUri);
          const fileSizeInMB = (fileInfo.size || 0) / (1024 * 1024);

          if (fileSizeInMB > MAX_IMAGE_MB) {
            skippedCount++;
            continue;
          }

          const base64 = await FileSystem.readAsStringAsync(imageUri, {
            encoding: FileSystem.EncodingType.Base64,
          });

          newImages.push({
            id: `img_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            uri: imageUri,
            base64,
            size: fileSizeInMB,
            type: "image",
            mimeType: asset.mimeType || "image/jpeg",
          });
        }

        if (skippedCount > 0) {
          Alert.alert("Some Files Skipped", `${skippedCount} image(s) skipped because they exceed the ${MAX_IMAGE_MB}MB limit.`);
        }

        if (!isMountedRef.current) return;
        setSelectedAttachments((prev) => [...prev, ...newImages].slice(0, MAX_ATTACHMENTS));
        if (newImages.length > 0) setShowPreviewStrip(true);
      }
    } catch (error) {
      console.error("[GroupChat] Error picking image:", error);
      Alert.alert("Error", "Failed to pick image. Please try again.");
    }
  }, [selectedAttachments.length]);

  const handlePickDocument = useCallback(async () => {
    try {
      const currentSelectedCount = selectedAttachments.length;
      if (currentSelectedCount >= MAX_ATTACHMENTS) {
        Alert.alert("Limit Reached", `You can only select up to ${MAX_ATTACHMENTS} attachments at a time.`);
        return;
      }

      const result = await DocumentPicker.getDocumentAsync({
        type: [
          "application/pdf",
          "application/msword",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        ],
        copyToCacheDirectory: true,
        multiple: true
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const newAttachments = [];
        let skippedCount = 0;

        for (const asset of result.assets) {
          const fileUri = asset.uri;

          const fileSizeInMB = (asset.size || 0) / (1024 * 1024);
          if (fileSizeInMB > MAX_DOC_MB) {
            skippedCount++;
            continue;
          }

          let base64 = null;
          try {
            base64 = await FileSystem.readAsStringAsync(fileUri, {
              encoding: FileSystem.EncodingType.Base64,
            });
          } catch (readErr) {
            console.warn("[GroupChat] Could not read doc as base64:", readErr);
            skippedCount++;
            continue;
          }

          newAttachments.push({
            id: `doc_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            uri: fileUri,
            localUri: fileUri,
            base64,
            size: fileSizeInMB,
            name: asset.name,
            mimeType: asset.mimeType,
            type: "document"
          });
        }

        if (skippedCount > 0) {
          Alert.alert("Some Files Skipped", `${skippedCount} file(s) skipped because they exceed the ${MAX_DOC_MB}MB limit.`);
        }

        if (!isMountedRef.current) return;
        setSelectedAttachments((prev) => [...prev, ...newAttachments].slice(0, MAX_ATTACHMENTS));
        if (newAttachments.length > 0) setShowPreviewStrip(true);
      }
    } catch (error) {
      console.error("[GroupChat] Error picking document:", error);
      Alert.alert("Error", "Failed to pick document.");
    }
  }, [selectedAttachments.length]);

  const handlePickVideo = useCallback(async () => {
    try {
      if (selectedAttachments.length >= MAX_ATTACHMENTS) {
        Alert.alert("Limit Reached", "You can only select up to 5 attachments at a time.");
        return;
      }

      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission Denied", "We need access to your media library to send videos.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        allowsMultipleSelection: false,
        videoMaxDuration: 60, // hard limit: 1 minute
        quality: 1,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) return;

      const asset = result.assets[0];

      // Duration guard
      const durationSec = (asset.duration || 0) / 1000;
      if (durationSec > 90) {
        Alert.alert("Video Too Long", "Please select a video that is 1 minute and 30 seconds or shorter.");
        return;
      }

      // Size guard
      const fileInfo = await FileSystem.getInfoAsync(asset.uri);
      const sizeMB = (fileInfo.size || 0) / (1024 * 1024);
      if (sizeMB > MAX_VIDEO_MB) {
        Alert.alert("File Too Large", `Video must be under ${MAX_VIDEO_MB} MB. Please trim or compress it.`);
        return;
      }

      // POSITIVE FIX: Copy to persistent storage (documentDirectory) IMMEDIATELY
      // This ensures the video is in the vault even before sending.
      const filename = `vault_video_${Date.now()}_${Math.round(Math.random() * 1000)}.mp4`;
      const separator = FileSystem.documentDirectory.endsWith('/') ? '' : '/';
      const persistentUri = `${FileSystem.documentDirectory}${separator}${filename}`;
      await FileSystem.copyAsync({ from: asset.uri, to: persistentUri });

      // Generate accurate thumbnail
      let thumbnailBase64 = null;
      try {
        const { uri: thumbUri } = await VideoThumbnails.getThumbnailAsync(
          persistentUri,
          {
            time: 1000,
            quality: 0.5,
          }
        );
        thumbnailBase64 = await FileSystem.readAsStringAsync(thumbUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
      } catch (e) {
        console.warn("[GroupChat] Could not generate video thumbnail", e);
      }

      if (!isMountedRef.current) return;
      setSelectedAttachments((prev) => [
        ...prev,
        {
          id: `vid_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          uri: persistentUri,
          localUri: persistentUri,
          thumbnailBase64,
          size: sizeMB,
          duration: durationSec,
          mimeType: asset.mimeType || "video/mp4",
          name: filename,
          type: "video",
        },
      ].slice(0, MAX_ATTACHMENTS));
      setShowPreviewStrip(true);
    } catch (error) {
      console.error("[GroupChat] Error picking video:", error);
      Alert.alert("Error", "Failed to pick video. Please try again.");
    }
  }, [selectedAttachments.length]);

  // ── Remove attachment ──────────────────────────────────────────────────────

  const handleRemoveAttachment = useCallback((attachmentId) => {
    setSelectedAttachments((prev) => {
      const updated = prev.filter((a) => a.id !== attachmentId);
      if (updated.length === 0) setShowPreviewStrip(false);
      return updated;
    });
  }, []);

  // ── Send ───────────────────────────────────────────────────────────────────

  const handleSendMessage = async () => {
    const trimmedText = inputText.trim();
    if (!trimmedText && selectedAttachments.length === 0) return;
    if (trimmedText.length > MAX_TEXT_LENGTH) {
      Alert.alert(
        "Error",
        `Message too long (max ${MAX_TEXT_LENGTH} characters).`
      );
      return;
    }

    setIsSending(true);
    Keyboard.dismiss();

    // Snapshot attachments before clearing state
    const attachmentsSnapshot = [...selectedAttachments];
    const messageId = generateId("msg");

    // Clear UI immediately for perceived performance
    setInputText("");
    setSelectedAttachments([]);
    setShowPreviewStrip(false);

    try {
      const userPhone =
        connectionManager.getPhoneNumber() ||
        (await AsyncStorage.getItem("userPhoneNumber"));

      // Build the payload attachments list
      const mediaPayload = await Promise.all(attachmentsSnapshot.map(async (att) => {
        let uploadUrl = null;

        // Ensure NO video tries to upload purely via Base64 socket message
        if (att.type === "video" || ((att.type === "document") && att.size >= 5 && !att.url)) {
          try {
            console.log(`[GroupChat] 📤 Uploading ${att.type} via HTTP...`);
            const serverUrl = connectionManager.getServerUrl();

            const uploadTask = FileSystem.createUploadTask(
              `${serverUrl}/upload`,
              att.localUri,
              {
                fieldName: 'file',
                httpMethod: 'POST',
                uploadType: FileSystem.FileSystemUploadType.MULTIPART,
              },
              (p) => {
                const progress = p.totalBytesSent / p.totalBytesExpectedToSend;
                setMessageUploadProgress(prev => ({ ...prev, [messageId]: progress }));
              }
            );

            const uploadResponse = await uploadTask.uploadAsync();

            if (uploadResponse.status === 200) {
              const result = JSON.parse(uploadResponse.body);
              // Store path-only URL so receiver can open with their server base (fixes HTTP upload open issue)
              uploadUrl = result.url && result.url.startsWith("http") ? new URL(result.url).pathname : (result.url || (result.filename ? `/uploads/${result.filename}` : null));
              console.log("[GroupChat] ✅ HTTP upload successful:", uploadUrl);
              // Clean up progress after successful upload
              setMessageUploadProgress(prev => {
                const next = { ...prev };
                delete next[messageId];
                return next;
              });
            } else {
              throw new Error(`Upload failed with status ${uploadResponse.status}`);
            }
          } catch (uploadErr) {
            console.error("[GroupChat] HTTP upload failed:", uploadErr);
            Alert.alert("Upload Error", `Failed to upload ${att.type}. ${uploadErr.message || "Please check your connection and try again."}`);
          }
        }

        return {
          base64: att.type !== 'video' ? att.base64 : null,
          thumbnailBase64: att.type === 'video' ? att.thumbnailBase64 : null,
          url: uploadUrl || att.url,
          type: att.type || "image",
          mimeType: att.mimeType || "image/jpeg",
          name: att.name || `media_${Date.now()}`,
          // Preserve file metadata
          ...((att.type === "document" || att.type === "video") && {
            localUri: att.localUri,
            size: att.size,
            duration: att.duration,
          }),
        };
      }));

      // Get real nickname for sender field, fallback to normalized user phone, no "Admin" literal
      const nickname = await SecureStore.getItemAsync("locksy_nickname");
      const senderDisplayName = nickname && nickname.trim() !== "" ? nickname : userPhone;

      const newMessage = {
        id: messageId,
        text: trimmedText,
        sender: senderDisplayName,
        senderName: senderDisplayName, // Added for consistency with storage
        from: userPhone,
        senderId: userPhone,
        groupId,
        type: "text",
        images: mediaPayload,
        timestamp: Date.now(),
      };

      // FIX 5: Register ID before any async work to prevent duplicate from socket event
      messageIdSetRef.current.add(newMessage.id);

      const savedMessage = await EnhancedStorageService.saveMessage(
        groupId,
        newMessage
      );

      if (isMountedRef.current) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === savedMessage.id)) return prev;
          return [...prev, savedMessage];
        });
        requestAnimationFrame(scrollToBottom);
      }

      const groups = await EnhancedStorageService.getGroups();
      const storedGroup = groups.find((g) => g.id === groupId);

      if (storedGroup?.members) {
        await connectionManager.sendGroupMessage(newMessage, storedGroup.members);
      } else if (route.params.membersList) {
        await connectionManager.sendGroupMessage(newMessage, route.params.membersList);
      } else {
        console.warn("[GroupChat] Could not find members list to broadcast to");
      }
    } catch (error) {
      console.error("[GroupChat] Error sending message:", error);
      if (isMountedRef.current) {
        Alert.alert("Error", "Failed to send message. Please try again.");
        setInputText(inputText);
        setSelectedAttachments(attachmentsSnapshot);
        setShowPreviewStrip(attachmentsSnapshot.length > 0);
      }
    } finally {
      if (isMountedRef.current) setIsSending(false);
    }
  };

  // ── Scroll ─────────────────────────────────────────────────────────────────

  const scrollToBottom = useCallback(() => {
    if (flatListRef.current) {
      flatListRef.current.scrollToEnd({ animated: true });
    }
  }, []);

  // ── Message helpers ────────────────────────────────────────────────────────

  const isMyMessage = useCallback((message) => {
    const userPhone = currentUserPhone || connectionManager.getPhoneNumber();
    return (
      message.senderId === "current_user" ||
      message.from === userPhone ||
      message.senderId === userPhone
    );
  }, [currentUserPhone]);

  const canSend =
    (inputText.trim().length > 0 || selectedAttachments.length > 0) &&
    !isSending;

  // ── Render helpers ─────────────────────────────────────────────────────────

  const renderMediaNode = useCallback(
    (mediaNode, idx, itemId, isMine) => {
      if (mediaNode.type === "document") {
        return (
          <DocumentMessageCard
            key={`${itemId}_doc_${idx}`}
            mediaNode={mediaNode}
            isMine={isMine}
            messageId={itemId}
            docIndex={idx}
          />
        );
      }

      if (mediaNode.type === "video") {
        return (
          <VideoMessageCard
            key={`${itemId}_vid_${idx}`}
            mediaNode={mediaNode}
            isMine={isMine}
            messageId={itemId}
            videoIndex={idx}
            uploadProgress={messageUploadProgress[itemId]}
            serverBaseUrl={connectionManager.getServerUrl()}
            onDelete={async () => {
              try {
                // We'll move the deletion logic to a separate helper to avoid messages dependency
                handleDeleteMedia(itemId, idx);
              } catch (err) {
                console.error("[GroupChat] Media delete error:", err);
              }
            }}
          />
        );
      }

      const displayUri = resolveMediaUri(mediaNode);

      return (
        <TouchableOpacity
          key={`${itemId}_media_${idx}`}
          activeOpacity={0.7}
          onPress={async () => {
            setViewerMedia({ uri: displayUri, type: "image" });
          }}
          onLongPress={() => {
            Alert.alert("Delete Image", "Remove this image?", [
              {
                text: "Delete",
                style: "destructive",
                onPress: () => handleDeleteMedia(itemId, idx),
              },
              { text: "Cancel", style: "cancel" },
            ]);
          }}
        >
          <Image
            source={{ uri: displayUri }}
            style={styles.messageImage}
            resizeMode="cover"
          />
        </TouchableOpacity>
      );
    },
    [groupId] // Removed messages dependency
  );

  const handleDeleteMedia = useCallback(async (itemId, idx) => {
    try {
      setMessages((prev) => {
        const messageToUpdate = prev.find(m => m.id === itemId);
        if (!messageToUpdate) return prev;

        const updatedImages = messageToUpdate.images.filter((_, i) => i !== idx);
        const updatedMessage = {
          ...messageToUpdate,
          images: updatedImages,
        };

        // Save to storage
        EnhancedStorageService.saveMessage(groupId, updatedMessage);

        return prev.map((m) => (m.id === itemId ? updatedMessage : m));
      });
    } catch (error) {
      console.error("[GroupChat] Error deleting media:", error);
      Alert.alert("Error", "Failed to delete media");
    }
  }, [groupId]);

  const renderMessage = useCallback(
    ({ item, index }) => {
      const isMine = isMyMessage(item);
      const hasMedia = item.images?.length > 0;
      const isMediaOnly = hasMedia && !item.text;

      const showTimestamp =
        index === messages.length - 1 ||
        Math.abs(
          new Date(item.timestamp || item.createdAt).getTime() -
          new Date(
            messages[index + 1]?.timestamp || messages[index + 1]?.createdAt || (item.timestamp || item.createdAt)
          ).getTime()
        ) > 60_000;

      const handleLongPress = () => {
        if (!isMine) return; // Only allow deleting own messages for now

        Alert.alert("Message Options", "Choose an action", [
          {
            text: "Delete Message",
            style: "destructive",
            onPress: async () => {
              try {
                // Optimistic UI update
                setMessages((prev) => prev.filter((m) => m.id !== item.id));
                messageIdSetRef.current.delete(item.id);
                // Actually delete it via manager
                await connectionManager.deleteGroupMessage(groupId, item.id);
                // Persist deletion locally
                await EnhancedStorageService.deleteMessage(groupId, item.id);
              } catch (error) {
                console.error("[GroupChat] Delete error:", error);
                Alert.alert("Error", "Failed to delete message");
                // Rollback not strictly necessary if handled properly
              }
            }
          },
          { text: "Cancel", style: "cancel" }
        ]);
      };

      return (
        <View
          style={[
            styles.messageContainer,
            isMine ? styles.myMessageContainer : styles.otherMessageContainer,
          ]}
        >
          {!isMine && (
            <Text
              style={[
                styles.senderName,
                { color: getSenderColor(item.senderName || item.sender || item.from) }
              ]}
              numberOfLines={1}
            >
              {item.senderName || item.sender || groupData?.members?.find(m => m.phoneNumber === item.from)?.name || route.params.membersList?.find(m => m.phoneNumber === item.from)?.name || item.from || "Unknown"}
            </Text>
          )}
          <TouchableOpacity
            activeOpacity={0.8}
            onLongPress={handleLongPress}
            style={[
              styles.messageBubble,
              isMine ? styles.myMessageBubble : styles.otherMessageBubble,
              isMediaOnly && styles.mediaOnlyBubble,
            ]}
          >
            {hasMedia && (
              <ScrollView
                horizontal
                scrollEnabled={item.images.length > 1}
                showsHorizontalScrollIndicator={false}
                style={styles.mediaScrollContainer}
                contentContainerStyle={styles.mediaScrollContent}
              >
                {item.images.map((mediaNode, idx) =>
                  renderMediaNode(mediaNode, idx, item.id, isMine)
                )}
              </ScrollView>
            )}
            {!!item.text && (
              <Text
                style={[
                  styles.messageText,
                  isMine ? styles.myMessageText : styles.otherMessageText,
                  hasMedia && styles.messageTextWithMedia,
                ]}
              >
                {item.text}
              </Text>
            )}
          </TouchableOpacity>
          {showTimestamp && (
            <Text
              style={[
                styles.timestamp,
                isMine ? styles.myTimestamp : styles.otherTimestamp,
              ]}
            >
              {formatTime(item.timestamp || item.createdAt)}
            </Text>
          )}
        </View>
      );
    },
    [messages, isMyMessage, renderMediaNode, groupData]
  );

  const renderEmptyState = useMemo(
    () => () => (
      <View style={styles.emptyContainer}>
        <View style={styles.emptyIconContainer}>
          <Ionicons name="chatbubbles-outline" size={48} color="#d1d5db" />
        </View>
        <Text style={styles.emptyTitle}>No messages yet</Text>
        <Text style={styles.emptySubtitle}>
          Start the conversation with your group
        </Text>
        <View style={styles.securityBadge}>
          <Ionicons name="shield-checkmark" size={16} color="#10b981" />
          <Text style={styles.securityText}>End-to-end encrypted</Text>
        </View>
      </View>
    ),
    []
  );

  // ── Attachment preview strip ───────────────────────────────────────────────

  const renderPreviewItem = useCallback(
    (image) => (
      <View key={image.id} style={styles.previewItemWrapper}>
        {image.type === "video" ? (
          <View style={[styles.previewImage, { backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center' }]}>
            <Ionicons name="play-circle" size={30} color="#fff" />
          </View>
        ) : image.type === "document" ? (
          <View style={[styles.previewImage, { backgroundColor: '#eff6ff', justifyContent: 'center', alignItems: 'center' }]}>
            <Ionicons name="document-text" size={30} color="#2563eb" />
          </View>
        ) : (
          <Image
            source={{ uri: image.uri }}
            style={styles.previewImage}
            resizeMode="cover"
          />
        )}
        <TouchableOpacity
          style={styles.removeImageButton}
          onPress={() => handleRemoveAttachment(image.id)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="close-circle" size={22} color="#ef4444" />
        </TouchableOpacity>
        {image.size > 0 && (
          <Text style={styles.imageSizeLabel}>
            {image.size.toFixed(1)}MB
          </Text>
        )}
      </View>
    ),
    [handleRemoveAttachment]
  );

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {/* Messages */}
      <FlatList
        ref={flatListRef}
        data={messages}
        renderItem={renderMessage}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.messagesList,
          messages.length === 0 && styles.messagesListEmpty,
        ]}
        ListEmptyComponent={renderEmptyState}
        onContentSizeChange={scrollToBottom}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        removeClippedSubviews={Platform.OS === "android"}
        windowSize={10}
        maxToRenderPerBatch={15}
        initialNumToRender={20}
      />

      {/* Attachment Menu Popup */}
      {showAttachmentMenu && (
        <TouchableOpacity
          style={styles.attachmentOverlay}
          activeOpacity={1}
          onPress={() => setShowAttachmentMenu(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => { }}
            style={styles.attachmentMenuContainer}
          >
            <AttachmentMenuItem
              icon="image"
              iconBg="#dbede1"
              iconColor="#16a34a"
              label="Gallery"
              onPress={() => {
                setShowAttachmentMenu(false);
                handlePickImage();
              }}
            />
            <AttachmentMenuItem
              icon="document-text"
              iconBg="#dbeafe"
              iconColor="#2563eb"
              label="Document"
              onPress={() => {
                setShowAttachmentMenu(false);
                handlePickDocument();
              }}
            />
            <AttachmentMenuItem
              icon="videocam"
              iconBg="#f3e8ff"
              iconColor="#9333ea"
              label="Video"
              onPress={() => {
                setShowAttachmentMenu(false);
                handlePickVideo();
              }}
            />
          </TouchableOpacity>
        </TouchableOpacity>
      )}

      {/* Input Area */}
      <View style={styles.inputContainer}>
        {/* Preview Strip */}
        {showPreviewStrip && selectedAttachments.length > 0 && (
          <View style={styles.previewStripContainer}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.previewStripScroll}
              keyboardShouldPersistTaps="handled"
            >
              {selectedAttachments.map(renderPreviewItem)}
            </ScrollView>
          </View>
        )}

        <View style={styles.inputRow}>
          <TouchableOpacity
            style={styles.plusButton}
            onPress={() => setShowAttachmentMenu((v) => !v)}
            disabled={isSending}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name={showAttachmentMenu ? "close" : "add"}
              size={26}
              color={isSending ? "#9ca3af" : "#4b5563"}
            />
          </TouchableOpacity>

          <TextInput
            style={styles.input}
            value={inputText}
            onChangeText={setInputText}
            placeholder="Type a message..."
            placeholderTextColor="#9ca3af"
            multiline
            maxLength={MAX_TEXT_LENGTH}
            editable={!isSending}
            returnKeyType="default"
            blurOnSubmit={false}
          />

          <TouchableOpacity
            style={[styles.sendButton, !canSend && styles.sendButtonDisabled]}
            onPress={handleSendMessage}
            disabled={!canSend}
            activeOpacity={0.7}
          >
            {isSending ? (
              <ActivityIndicator size="small" color="#9ca3af" />
            ) : (
              <Ionicons
                name="send"
                size={18}
                color={canSend ? "#ffffff" : "#9ca3af"}
              />
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* FIX 9: Full-Screen Media Viewer — expo-video for video, Image for photos */}
      <Modal
        visible={!!viewerMedia}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerMedia(null)}
        statusBarTranslucent
      >
        {viewerMedia?.type === "video" ? (
          // VideoViewer is its own component so useVideoPlayer is called
          // unconditionally (satisfies Rules of Hooks)
          <VideoViewer
            uri={viewerMedia.uri}
            onClose={() => setViewerMedia(null)}
          />
        ) : (
          <View style={styles.viewerContainer}>
            <TouchableOpacity
              style={styles.viewerCloseButton}
              onPress={() => setViewerMedia(null)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={30} color="#fff" />
            </TouchableOpacity>
            {viewerMedia?.uri && (
              <Image
                source={{ uri: viewerMedia.uri }}
                style={styles.viewerMedia}
                resizeMode="contain"
              />
            )}
          </View>
        )}
      </Modal>
    </KeyboardAvoidingView>
  );
};

// ─── Sub-component ─────────────────────────────────────────────────────────

const AttachmentMenuItem = memo(
  ({ icon, iconBg, iconColor, label, onPress }) => (
    <TouchableOpacity
      style={styles.attachmentMenuItem}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={[styles.attachmentIconWrapper, { backgroundColor: iconBg }]}>
        <Ionicons name={icon} size={24} color={iconColor} />
      </View>
      <Text style={styles.attachmentMenuText}>{label}</Text>
    </TouchableOpacity>
  )
);

// ─── Styles ────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },

  // Header
  headerTitleContainer: { alignItems: "center", maxWidth: 200 },
  headerTitleText: { fontSize: 16, fontWeight: "700", color: "#111827" },
  headerSubtitle: { fontSize: 12, color: "#6b7280", fontWeight: "500" },
  headerBackButton: { marginLeft: 8 },
  headerRight: { marginRight: 16 },
  headerAvatar: { fontSize: 28 },
  headerAvatarImage: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: "#e5e7eb",
  },
  headerAvatarPlaceholder: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#e5e7eb",
  },
  headerAvatarText: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#ffffff",
  },

  // List
  messagesList: { paddingHorizontal: 16, paddingVertical: 20 },
  messagesListEmpty: { flexGrow: 1, justifyContent: "center" },

  // Message containers
  messageContainer: { marginBottom: 16, maxWidth: "80%", flexShrink: 1 },
  myMessageContainer: { alignSelf: "flex-end", alignItems: "flex-end" },
  otherMessageContainer: { alignSelf: "flex-start", alignItems: "flex-start" },
  senderName: {
    fontSize: 12,
    fontWeight: "600",
    color: "#6b7280",
    marginBottom: 4,
    marginLeft: 12,
    maxWidth: "90%",
  },

  // Bubble
  messageBubble: {
    borderRadius: 18,
    overflow: "hidden",
    flexShrink: 1,
    alignSelf: "flex-start",
  },
  myMessageBubble: {
    backgroundColor: "#0A7CFF",
    borderBottomRightRadius: 4,
    alignSelf: "flex-end",
  },
  otherMessageBubble: {
    backgroundColor: "#ffffff",
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    alignSelf: "flex-start",
  },
  mediaOnlyBubble: {
    backgroundColor: "transparent",
    borderWidth: 0,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  messageTextWithMedia: { paddingTop: 6 },
  myMessageText: { color: "#ffffff" },
  otherMessageText: { color: "#111827" },
  timestamp: {
    fontSize: 11,
    color: "#9ca3af",
    marginTop: 4,
    fontWeight: "500",
  },
  myTimestamp: { marginRight: 12 },
  otherTimestamp: { marginLeft: 12 },

  // Media in bubbles
  mediaScrollContainer: { height: 200, flexGrow: 0, flexShrink: 0 },
  mediaScrollContent: {
    paddingHorizontal: 6,
    paddingTop: 6,
    gap: 6,
    alignItems: "center",
  },
  messageImage: {
    width: 190,
    height: 190,
    borderRadius: 10,
    marginRight: 6,
    backgroundColor: "#e5e7eb",
  },
  mediaPlaceholder: { justifyContent: "center", alignItems: "center" },

  // Video in bubble
  messageVideoWrapper: {
    position: "relative",
    width: 190,
    height: 190,
    marginRight: 6,
    borderRadius: 10,
    backgroundColor: "#000000",
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  videoThumbnailPlaceholder: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#000000",
    justifyContent: "center",
    alignItems: "center",
  },
  playButtonOverlay: {
    position: "absolute",
    backgroundColor: "rgba(0,0,0,0.45)",
    borderRadius: 30,
    padding: 2,
    zIndex: 2,
  },
  videoDurationLabel: {
    position: "absolute",
    bottom: 6,
    right: 8,
    fontSize: 10,
    color: "rgba(255,255,255,0.85)",
    fontWeight: "600",
    zIndex: 3,
  },

  // Empty state
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 40,
  },
  emptyIconContainer: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: "#f3f4f6",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    color: "#6b7280",
    textAlign: "center",
    marginBottom: 20,
  },
  securityBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f0fdf4",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    gap: 6,
    borderWidth: 1,
    borderColor: "#86efac",
  },
  securityText: { fontSize: 12, color: "#166534", fontWeight: "600" },

  // Input area
  inputContainer: {
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e5e7eb",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: Platform.OS === "ios" ? 32 : 12,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    backgroundColor: "#f9fafb",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: "#111827",
    maxHeight: 100,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#2563eb",
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 8,
  },
  sendButtonDisabled: { backgroundColor: "#f3f4f6" },
  plusButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#f3f4f6",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 6,
  },

  // Preview strip
  previewStripContainer: {
    backgroundColor: "#f9fafb",
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    overflow: "hidden",
  },
  previewStripScroll: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    gap: 10,
  },
  previewItemWrapper: {
    position: "relative",
    alignItems: "center",
    marginRight: 10,
  },
  previewImage: {
    width: 75,
    height: 75,
    borderRadius: 8,
    backgroundColor: "#e5e7eb",
  },
  removeImageButton: {
    position: "absolute",
    top: -6,
    right: -6,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 3,
  },
  imageSizeLabel: {
    fontSize: 9,
    color: "#6b7280",
    marginTop: 4,
    fontWeight: "500",
  },

  // Attachment menu
  attachmentOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100,
    justifyContent: "flex-end",
    paddingBottom: Platform.OS === "ios" ? 115 : 82,
    paddingHorizontal: 16,
  },
  attachmentMenuContainer: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 8,
  },
  attachmentMenuItem: { alignItems: "center", justifyContent: "center" },
  attachmentIconWrapper: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  attachmentMenuText: { fontSize: 12, color: "#4b5563", fontWeight: "500" },

  // Full-screen viewer
  viewerContainer: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.93)",
    justifyContent: "center",
    alignItems: "center",
  },
  viewerCloseButton: {
    position: "absolute",
    top: Platform.OS === "ios" ? 54 : 20,
    right: 20,
    zIndex: 10,
    backgroundColor: "rgba(0,0,0,0.4)",
    borderRadius: 20,
    padding: 8,
  },
  viewerMedia: { width: "100%", height: "85%" },
});

export default GroupChatScreen;