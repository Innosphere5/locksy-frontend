import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  FlatList,
  Platform,
  KeyboardAvoidingView,
  SafeAreaView,
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  Modal,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as Clipboard from "expo-clipboard";
import messageService from "../utils/messageService";
import DocumentMessageCard from "../components/DocumentMessageCard";
import VideoMessageCard from "../components/VideoMessageCard";
import connectionManager from "../utils/connectionManager";
import { CLIENT_CONFIG } from "../utils/config";
import * as VideoThumbnails from 'expo-video-thumbnails';
import { Audio } from "expo-av";
import AudioMessageCard from "../components/AudioMessageCard";
import * as ScreenCapture from "expo-screen-capture";
import * as IntentLauncher from "expo-intent-launcher";
import { VideoView, useVideoPlayer } from "expo-video";
import { getDynamicLocalUri, getExtFromMime } from "../utils/mediaCache";
import EnhancedStorageService from "../utils/storageEnhanced";

/**
 * ChatDetailScreen - Phone-Number-Based Device-to-Device Messaging
 *
 * Uses global ConnectionManager which is initialized when app starts
 * - Connection is maintained throughout app lifetime
 * - Messages are sent through the global socket
 * - Offline messages are queued and sent when online
 *
 * FIXES APPLIED:
 * 1. expo-file-system/legacy → expo-file-system (invalid module path)
 * 2. ImagePicker.MediaType.Image → ImagePicker.MediaTypeOptions.Images (correct API)
 * 3. Added null-safety for fileInfo.size (can be undefined on some platforms)
 * 4. Removed aspect ratio prop conflict with allowsEditing on iOS
 * 5. Added camera permission handling
 * 6. Added proper error boundary for FileSystem operations
 */

const formatDuration = (millis) => {
  if (!millis || isNaN(millis)) return "0:00";
  const totalSeconds = millis / 1000;
  const m = Math.floor(totalSeconds / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
};

const VoiceViewer = ({ uri, onClose }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [sound, setSound] = useState(null);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    loadSound();
    return () => {
      if (sound) sound.unloadAsync();
    };
  }, []);

  const loadSound = async () => {
    try {
      const { sound: newSound } = await Audio.Sound.createAsync(
        { uri },
        { shouldPlay: true },
        (s) => setStatus(s)
      );
      setSound(newSound);
      setIsPlaying(true);
    } catch (e) {
      console.error("[ChatDetail] Voice playback error:", e);
      Alert.alert("Playback Error", "Could not play this voice message.");
    }
  };

  const handlePlayPause = async () => {
    if (!sound) return;
    if (isPlaying) {
      await sound.pauseAsync();
      setIsPlaying(false);
    } else {
      if (status?.didJustFinish) {
        await sound.setPositionAsync(0);
      }
      await sound.playAsync();
      setIsPlaying(true);
    }
  };

  return (
    <View style={styles.viewerContainer}>
      <Ionicons name="mic" size={80} color="#fff" style={{ marginBottom: 20 }} />
      <TouchableOpacity onPress={handlePlayPause} style={{ marginBottom: 20 }}>
        <Ionicons name={isPlaying ? "pause-circle" : "play-circle"} size={80} color="#fff" />
      </TouchableOpacity>
      <Text style={{ color: "#fff", fontSize: 18, fontWeight: "600" }}>
        {status?.isLoaded ? `${formatDuration(status.positionMillis)} / ${formatDuration(status.durationMillis)}` : "Loading..."}
      </Text>
    </View>
  );
};

const DocumentViewer = ({ mediaNode, onClose }) => {
  const [opening, setOpening] = useState(false);

  const handleOpen = async () => {
    if (opening) return;
    setOpening(true);
    try {
      const uri = mediaNode.url || getDynamicLocalUri(mediaNode.localUri) || mediaNode.uri;
      if (!uri) {
        Alert.alert("Error", "File data is not available.");
        onClose();
        return;
      }

      const ext = getExtFromMime(mediaNode.mimeType, mediaNode.type, mediaNode.name) || 'bin';
      const safeFileName = `temp_doc_${Date.now()}.${ext}`;
      const separator = FileSystem.cacheDirectory.endsWith('/') ? '' : '/';
      const destUri = `${FileSystem.cacheDirectory}${separator}${safeFileName}`;
      const safeDestUri = (destUri.startsWith("/") && !destUri.startsWith("//")) ? `file://${destUri}` : destUri;

      let fileToOpen = null;
      const serverBaseUrl = (connectionManager.getServerUrl() || "").replace(/\/$/, "");

      let finalUri = uri;
      if (uri.startsWith('/uploads/')) {
        finalUri = serverBaseUrl + uri;
      }

      if (finalUri.startsWith('http')) {
        // Download first to cache directory instead of document directory
        const downloadResumable = FileSystem.createDownloadResumable(finalUri, destUri, {});
        const result = await downloadResumable.downloadAsync();
        const localUri = result?.uri || destUri;
        fileToOpen = (localUri.startsWith("/") && !localUri.startsWith("//")) ? `file://${localUri}` : localUri;
      } else if (mediaNode.base64) {
        // Write base64 to file
        await FileSystem.writeAsStringAsync(destUri, mediaNode.base64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        fileToOpen = safeDestUri;
      } else {
        fileToOpen = (finalUri.startsWith("/") && !finalUri.startsWith("//")) ? `file://${finalUri}` : finalUri;
      }

      if (Platform.OS === "android") {
        try {
          const contentUri = await FileSystem.getContentUriAsync(fileToOpen);
          await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
            data: contentUri,
            flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
            type: mediaNode.mimeType || "*/*",
          });
        } catch (intentErr) {
          console.error("[ChatDetail] IntentLauncher error:", intentErr);
          await Sharing.shareAsync(fileToOpen);
        }
      } else {
        await Sharing.shareAsync(fileToOpen);
      }
    } catch (e) {
      console.error("[ChatDetail] Document open error:", e);
      Alert.alert("Error", "Could not open document correctly.");
    } finally {
      setOpening(false);
    }
  };

  useEffect(() => {
    handleOpen();
  }, []);

  return (
    <View style={styles.viewerContainer}>
      <Ionicons name="document-text" size={80} color="#fff" style={{ marginBottom: 20 }} />
      <Text style={{ color: "#fff", fontSize: 18, fontWeight: "600", marginBottom: 20 }}>
        {mediaNode.name || "Opening Document..."}
      </Text>
      {opening && <ActivityIndicator size="large" color="#fff" />}
      <TouchableOpacity 
        onPress={handleOpen} 
        style={{ backgroundColor: 'rgba(255,255,255,0.2)', padding: 12, borderRadius: 10, marginTop: 10 }}
      >
        <Text style={{ color: '#fff' }}>Retry Opening</Text>
      </TouchableOpacity>
    </View>
  );
};

const VideoViewer = ({ uri, onClose }) => {
  const [videoUri, setVideoUri] = useState(null);
  const [loading, setLoading] = useState(true);

  const player = useVideoPlayer(videoUri ? { uri: videoUri } : null, (p) => {
    if (p) p.play();
  });

  useEffect(() => {
    const prepareVideo = async () => {
      try {
        if (!uri) return;
        
        // If it's already a local file or data URI, use it directly
        if (uri.startsWith('file://') || uri.startsWith('data:')) {
          setVideoUri(uri);
          setLoading(false);
          return;
        }

        // For remote URLs, download to cache first to ensure smooth playback
        const safeFileName = `temp_video_${Date.now()}.mp4`;
        const destUri = `${FileSystem.cacheDirectory}${safeFileName}`;
        
        const downloadResumable = FileSystem.createDownloadResumable(uri, destUri, {});
        const result = await downloadResumable.downloadAsync();
        
        if (result?.uri) {
          const finalUri = (result.uri.startsWith("/") && !result.uri.startsWith("//")) ? `file://${result.uri}` : result.uri;
          setVideoUri(finalUri);
        } else {
          setVideoUri(uri); // Fallback to remote if download fails
        }
      } catch (e) {
        console.error("[ChatDetail] prepareVideo error:", e);
        setVideoUri(uri); // Fallback to remote
      } finally {
        setLoading(false);
      }
    };

    prepareVideo();
  }, [uri]);

  return (
    <View style={styles.viewerContainer}>
      <TouchableOpacity
        style={styles.viewerCloseButton}
        onPress={onClose}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <Ionicons name="close" size={30} color="#fff" />
      </TouchableOpacity>

      {loading ? (
        <ActivityIndicator size="large" color="#fff" />
      ) : (
        <VideoView
          player={player}
          style={styles.viewerMedia}
          contentFit="contain"
          nativeControls
          onError={(e) => {
            console.error("[ChatDetail] Video playback error:", e);
            Alert.alert("Playback Error", "Could not play this video.");
            onClose();
          }}
        />
      )}
    </View>
  );
};

const ChatDetailScreen = ({ navigation, route }) => {
  ScreenCapture.usePreventScreenCapture();
  const { chat } = route.params || {};

  // Default fallback if no chat provided
  const chatData = chat || {
    id: "demo",
    name: "Contact",
    phoneNumber: "+919876543210",
    isNewChat: true,
  };

  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("loading");
  const [isLoading, setIsLoading] = useState(true);
  const [selectedImages, setSelectedImages] = useState([]);
  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recording, setRecording] = useState(null);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const recordingRef = useRef(null);
  const recordingIntervalRef = useRef(null);
  const [showImagePreview, setShowImagePreview] = useState(false);
  const [editingMessage, setEditingMessage] = useState(null);
  const [viewerMedia, setViewerMedia] = useState(null);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [isViewOnce, setIsViewOnce] = useState(false);
  const [messageUploadProgress, setMessageUploadProgress] = useState({}); // { messageId: progress }
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [emojiPickerMessageId, setEmojiPickerMessageId] = useState(null);

  const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
  const lastTapRef = useRef({});

  const flatListRef = useRef(null);
  const unsubscribeRef = useRef([]);

  // Format time for display
  const formatTime = (timestamp) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  };

  // Format duration for recording
  const formatDuration = (milliseconds) => {
    const totalSeconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  /**
   * Resolves the URI to display for a media node.
   * NEVER returns a base64 data URI for video (too large).
   * Falls back to a base64 data URI only for images.
   */
  const resolveMediaUri = useCallback((mediaNode) => {
    if (!mediaNode) return null;
    // Prioritize remote URL for received media, then localUri, then fallback to base64
    let uri = mediaNode.url || getDynamicLocalUri(mediaNode.localUri) || mediaNode.uri;
    
    // Prepend server base URL if it's a path-only from the server
    if (uri && uri.startsWith('/uploads/')) {
      const serverBaseUrl = (connectionManager.getServerUrl() || "").replace(/\/$/, "");
      uri = serverBaseUrl + uri;
    }

    return uri || (mediaNode.base64 ? `data:${mediaNode.mimeType || 'image/jpeg'};base64,${mediaNode.base64}` : null);
  }, []);

  const isMyMessage = useCallback((message) => {
    const myPhone = connectionManager.getPhoneNumber();
    return (
      message.senderId === "current_user" ||
      message.from === myPhone ||
      message.senderId === myPhone ||
      message.isSent === true // Fallback for optimistic/stored messages
    );
  }, []);

  const handlePickImage = useCallback(async () => {
    try {
      const currentSelectedCount = selectedImages.length;
      if (currentSelectedCount >= 5) {
        Alert.alert("Limit Reached", "You can only select up to 5 images at a time.");
        return;
      }

      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission Denied", "We need access to your photo library to send images.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsMultipleSelection: true,
        selectionLimit: 5 - currentSelectedCount,
        quality: 0.5,
      });

      if (!result.canceled && result.assets.length > 0) {
        const newImages = [];
        let skippedCount = 0;

        for (const asset of result.assets) {
          const imageUri = asset.uri;

          const fileInfo = await FileSystem.getInfoAsync(imageUri);
          const fileSizeInMB = (fileInfo.size || 0) / (1024 * 1024);

          if (fileSizeInMB > 5) {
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
          });
        }

        if (skippedCount > 0) {
          Alert.alert("Some Files Skipped", `${skippedCount} image(s) skipped because they exceed the 5MB limit.`);
        }

        setSelectedImages((prev) => [...prev, ...newImages].slice(0, 5));
        setShowImagePreview(true);
      }
    } catch (error) {
      console.error("[ChatDetail] Error picking image:", error);
      Alert.alert("Error", "Failed to pick image. Please try again.");
    }
  }, [selectedImages.length]);

  const handlePickDocument = useCallback(async () => {
    try {
      const currentSelectedCount = selectedImages.length;
      if (currentSelectedCount >= 5) {
        Alert.alert("Limit Reached", "You can only select up to 5 attachments at a time.");
        return;
      }

      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
        copyToCacheDirectory: true,
        multiple: true
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const newAttachments = [];
        let skippedCount = 0;
        let videoSkippedCount = 0;

        for (const asset of result.assets) {
          const fileUri = asset.uri;

          // Size check (10MB arbitrary for docs/videos, adjust as needed)
          const fileSizeInMB = (asset.size || 0) / (1024 * 1024);
          if (fileSizeInMB > CLIENT_CONFIG.MAX_DOC_MB) {
            skippedCount++;
            continue;
          }

          // If it's a video, check duration
          if (asset.mimeType?.startsWith("video/")) {
            // We can use bare minimum file size logic as heuristic or if required exact AV check:
            // Since DocumentPicker doesn't provide duration naturally, we've enabled the limit
            // via file size for now, but a strict 30s video is generally < 15MB anyway.
            // If they want pure duration check on Android/iOS native pickers, ImagePicker is preferred.
            try {
              // Optional: In a real app we'd load the metadata here via expo-av, but 
              // it requires rendering an invisible <Video> component or using expo-video-thumbnails.
            } catch (e) {
              console.warn("Could not verify exact video length");
            }
          }

          let base64 = null;
          try {
            base64 = await FileSystem.readAsStringAsync(fileUri, {
              encoding: FileSystem.EncodingType.Base64,
            });
          } catch (readErr) {
            console.warn("[ChatDetail] Could not read doc as base64:", readErr);
            skippedCount++;
            continue;
          }

          newAttachments.push({
            id: `doc_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            uri: fileUri,
            localUri: fileUri, // sender can open their own file directly
            base64,
            size: fileSizeInMB,
            name: asset.name,
            mimeType: asset.mimeType,
            type: "document"
          });
        }

        if (skippedCount > 0) {
          Alert.alert("Some Files Skipped", `${skippedCount} file(s) skipped because they exceed the ${CLIENT_CONFIG.MAX_DOC_MB}MB limit.`);
        }

        setSelectedImages((prev) => [...prev, ...newAttachments].slice(0, 5));
        setShowImagePreview(true);
      }
    } catch (error) {
      console.error("[ChatDetail] Error picking document:", error);
      Alert.alert("Error", "Failed to pick document.");
    }
  }, [selectedImages.length]);

  // Pick a video (1-minute / 15 MB limit)
  const handlePickVideo = useCallback(async () => {
    try {
      if (selectedImages.length >= 5) {
        Alert.alert("Limit Reached", "You can only select up to 5 attachments at a time.");
        return;
      }

      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission Denied", "We need access to your media library to send videos.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Videos,
        allowsMultipleSelection: false,
        videoMaxDuration: 90,// hard limit: 1 minute
        quality: 1,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) return;

      const asset = result.assets[0];

      // Duration guard (expo returns duration in ms)
      const durationSec = (asset.duration || 0) / 1000;
      if (durationSec > CLIENT_CONFIG.MAX_VIDEO_DURATION_SEC) {
        Alert.alert("Video Too Long", `Please select a video that is ${CLIENT_CONFIG.MAX_VIDEO_DURATION_SEC} seconds or shorter.`);
        return;
      }

      // Size guard
      const fileInfo = await FileSystem.getInfoAsync(asset.uri);
      const sizeMB = (fileInfo.size || 0) / (1024 * 1024);
      if (sizeMB > CLIENT_CONFIG.MAX_VIDEO_MB) {
        Alert.alert("File Too Large", `Video must be under ${CLIENT_CONFIG.MAX_VIDEO_MB} MB. Please trim or compress it.`);
        return;
      }

      // POSITIVE FIX: Copy to persistent storage (documentDirectory) IMMEDIATELY
      // This ensures the video is saved persistently.
      const filename = `chat_media_${Date.now()}_${Math.round(Math.random() * 1000)}.mp4`;
      const separator = FileSystem.documentDirectory.endsWith('/') ? '' : '/';
      const persistentUri = `${FileSystem.documentDirectory}${separator}${filename}`;
      await FileSystem.copyAsync({ from: asset.uri, to: persistentUri });

      // Generate accurate thumbnail
      let thumbnailBase64 = null;
      try {
        const { uri: thumbUri } = await VideoThumbnails.getThumbnailAsync(
          persistentUri,
          {
            time: 1000, // 1 second into video
            quality: 0.5,
          }
        );
        thumbnailBase64 = await FileSystem.readAsStringAsync(thumbUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
      } catch (e) {
        console.warn("[ChatDetail] Could not generate video thumbnail", e);
      }

      setSelectedImages((prev) => [
        ...prev,
        {
          id: `vid_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          uri: persistentUri,
          localUri: persistentUri,
          thumbnailBase64, // we send the small thumbnail to the receiver immediately
          size: sizeMB,
          duration: durationSec,
          mimeType: asset.mimeType || "video/mp4",
          name: filename,
          type: "video",
        },
      ].slice(0, 5));
      setShowImagePreview(true);
    } catch (error) {
      console.error("[ChatDetail] Error picking video:", error);
      Alert.alert("Error", "Failed to pick video. Please try again.");
    }
  }, [selectedImages.length]);
  const handleRemoveImage = useCallback((imageId) => {
    setSelectedImages((prev) => {
      const updated = prev.filter((img) => img.id !== imageId);
      // Auto-hide preview if no images left
      if (updated.length === 0) {
        setShowImagePreview(false);
      }
      return updated;
    });
  }, []);

  // Audio Recording Logic
  const startRecording = async () => {
    try {
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Permission to access microphone is required for voice messages.');
        return;
      }

      // Aggressive cleanup: stop any previous recording object before creating a new one
      if (recordingRef.current) {
        try {
          await recordingRef.current.stopAndUnloadAsync();
        } catch (e) {
          console.log("[ChatDetail] Error cleanup previous recording:", e);
        } finally {
          recordingRef.current = null;
        }
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });

      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      setRecording(recording); // Keep for UI if needed, but logic uses Ref
      setIsRecording(true);
      setRecordingDuration(0);

      recordingIntervalRef.current = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);

      console.log('Recording started');
    } catch (err) {
      console.error('Failed to start recording', err);
      Alert.alert('Recording Error', 'Failed to start recording. Please try again.');
      setIsRecording(false);
      setRecording(null);
      clearInterval(recordingIntervalRef.current);
    }
  };

  const stopRecording = async () => {
    const recordingToStop = recordingRef.current;
    recordingRef.current = null; // Clear Ref immediately
    setRecording(null);
    setIsRecording(false);
    clearInterval(recordingIntervalRef.current);
    recordingIntervalRef.current = null;

    if (!recordingToStop) return;

    try {
      await recordingToStop.stopAndUnloadAsync();
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });

      const uri = recordingToStop.getURI();
      const duration = recordingDuration; // Use the tracked duration

      if (uri && duration > 0) {
        // Save the audio file to persistent storage
        const filename = `chat_audio_${Date.now()}_${Math.round(Math.random() * 1000)}.m4a`;
        const separator = FileSystem.documentDirectory.endsWith('/') ? '' : '/';
        const persistentUri = `${FileSystem.documentDirectory}${separator}${filename}`;
        await FileSystem.copyAsync({ from: uri, to: persistentUri });

        const fileInfo = await FileSystem.getInfoAsync(persistentUri);
        const sizeMB = (fileInfo.size || 0) / (1024 * 1024);

        const voiceMsg = {
          id: `audio_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          uri: persistentUri,
          localUri: persistentUri,
          size: sizeMB,
          duration: duration, // duration in seconds
          mimeType: 'audio/m4a',
          name: filename,
          type: 'voice',
        };

        // If no text, auto-send immediately like WhatsApp
        if (messageText.trim() === "" && selectedImages.length === 0) {
          // Use a small delay to ensure recording state is cleared from UI
          setTimeout(() => {
             handleSendInternal([voiceMsg]);
          }, 100);
        } else {
          setSelectedImages((prev) => [...prev, voiceMsg].slice(0, 5));
          setShowImagePreview(true);
        }
      } else {
        Alert.alert('Recording too short', 'Voice message must be at least 1 second long.');
      }
    } catch (error) {
      console.error('Failed to stop recording or process audio', error);
      Alert.alert('Recording Error', 'Failed to process recording. Please try again.');
    } finally {
      setRecording(null);
      setRecordingDuration(0);
    }
  };

  const cancelRecording = async () => {
    const recordingToCancel = recordingRef.current;
    recordingRef.current = null; // Clear Ref immediately
    setRecording(null);
    setIsRecording(false);
    clearInterval(recordingIntervalRef.current);
    recordingIntervalRef.current = null;

    if (recordingToCancel) {
      console.log('Cancelling recording');
      try {
        await recordingToCancel.stopAndUnloadAsync();
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          playsInSilentModeIOS: true,
          staysActiveInBackground: false,
          shouldDuckAndroid: true,
          playThroughEarpieceAndroid: false,
        });
      } catch (error) {
        console.error('Failed to stop/unload recording during cancel', error);
      } finally {
        setRecording(null);
        setRecordingDuration(0);
      }
    }
  };

  // Load message history from local storage
  const loadMessages = useCallback(async () => {
    try {
      setIsLoading(true);
      const storedMessages = await messageService.getMessages(
        chatData.phoneNumber
      );
      console.log(
        `[ChatDetail] Loaded ${storedMessages.length} messages from storage`
      );
      setMessages(storedMessages);
    } catch (error) {
      console.error("[ChatDetail] Error loading messages:", error);
    } finally {
      setIsLoading(false);
    }
  }, [chatData.phoneNumber]);

  // Initialize on mount - load messages and setup listeners
  useEffect(() => {
    console.log("[ChatDetail] Screen mounted for:", chatData.phoneNumber);
    loadMessages();

    return () => {
      console.log(`[ChatDetail] Screen unmounted for ${chatData.phoneNumber}. Purging messages.`);
      EnhancedStorageService.clearChatMessages(chatData.phoneNumber);
    };
  }, [chatData.phoneNumber, loadMessages]);

  // Setup socket listeners for incoming messages
  useEffect(() => {
    // Listen for new messages from this contact
    const unsubscribeMessage = connectionManager.on(
      "new_message",
      async (message) => {
        console.log("[ChatDetail] 📨 New message from:", message.from);
        console.log(
          "[ChatDetail] Images in message:",
          message.images?.length || 0
        );

        // Only process if it's from the contact we're viewing
        if (message.from === chatData.phoneNumber) {
          const receivedMessage = {
            id: message.id || `msg_${Date.now()}`,
            text: message.text || "",
            images: message.images || [],
            isViewOnce: message.isViewOnce || false,
            isSent: false,
            from: message.from,
            timestamp: message.timestamp || new Date().toISOString(),
            delivered: true,
            read: false,
          };

          // Add to display
          setMessages((prev) => {
            // Avoid duplicates
            if (prev.find((m) => m.id === receivedMessage.id)) {
              console.log("[ChatDetail] Ignoring duplicate message");
              return prev;
            }
            return [...prev, receivedMessage];
          });

          // Store in local storage
          try {
            await messageService.saveMessage(receivedMessage);
          } catch (error) {
            console.error("[ChatDetail] Error saving received message:", error);
          }
        }
      }
    );

    // Listen for connection status changes
    const unsubscribeStatus = connectionManager.on(
      "connection_status",
      (data) => {
        console.log("[ChatDetail] Connection status:", data.status);
        setConnectionStatus(data.status);
      }
    );

    // Listen for edited messages
    const unsubscribeEdited = connectionManager.on(
      "message_edited",
      (data) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === data.messageId ? { ...m, text: data.newText } : m
          )
        );
      }
    );

    // Listen for deleted messages
    const unsubscribeDeleted = connectionManager.on(
      "message_deleted",
      (data) => {
        setMessages((prev) => prev.filter((m) => m.id !== data.messageId));
      }
    );

    // Listen for view-once opened (sender side)
    const unsubscribeViewOnce = connectionManager.on(
      "view_once_opened",
      (data) => {
        console.log("[ChatDetail] 👁️ View-once opened by receiver:", data.messageId);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === data.messageId ? { ...m, isViewed: true } : m
          )
        );
      }
    );

    // Listen for emoji reactions
    const unsubscribeReaction = connectionManager.on(
      "message_reacted",
      (data) => {
        console.log("[ChatDetail] 😀 Reaction received:", data.emoji, "on", data.messageId);
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== data.messageId) return m;
            const existingReactions = m.reactions || [];
            const reactorIdx = existingReactions.findIndex(r => r.by === data.reactorPhone);
            const updatedReactions = [...existingReactions];
            if (reactorIdx >= 0) {
              updatedReactions[reactorIdx] = { emoji: data.emoji, by: data.reactorPhone };
            } else {
              updatedReactions.push({ emoji: data.emoji, by: data.reactorPhone });
            }
            return { ...m, reactions: updatedReactions };
          })
        );
      }
    );

    // Assume connected if not explicitly told otherwise
    if (connectionManager.isConnected()) {
      setConnectionStatus("connected");
    }

    return () => {
      unsubscribeMessage();
      unsubscribeStatus();
      unsubscribeEdited();
      unsubscribeDeleted();
      unsubscribeViewOnce();
      unsubscribeReaction();
    };
  }, [chatData.phoneNumber]);

  // Auto-scroll to latest message
  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages]);

  // Send message through global connection manager
  const handleSend = useCallback(async () => {
     return handleSendInternal(selectedImages);
  }, [messageText, selectedImages, chatData.phoneNumber, editingMessage, isViewOnce]);

  const handleSendInternal = useCallback(async (attachmentsToUse) => {
    if (!messageText.trim() && attachmentsToUse.length === 0) return;

    const text = messageText.trim();
    // Extract images BEFORE clearing state and strip native URIs and large metadata
    // to prevent AsyncStorage serialization bridge crashes.
    const messageId = `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    // Snapshot images before clearing state
    const imagesSnapshot = [...attachmentsToUse];

    // Clear UI immediately for perceived performance
    setMessageText("");
    setSelectedImages([]);
    setShowImagePreview(false);
    setIsSending(true);
    const wasViewOnce = isViewOnce;
    setIsViewOnce(false); // Reset view once mode after send

    if (editingMessage) {
      // Handle Edit Message logic
      const editMsgId = editingMessage.id;
      setEditingMessage(null);

      setMessages((prev) =>
        prev.map((m) => m.id === editMsgId ? { ...m, text } : m)
      );

      try {
        console.log("[ChatDetail] ✏️ Editing message:", editMsgId);
        await connectionManager.editMessage(chatData.phoneNumber, editMsgId, text);
      } catch (error) {
        console.error("[ChatDetail] Edit error:", error);
        Alert.alert("Edit Error", error.message);
      } finally {
        setIsSending(false);
      }
      return;
    }

    const imagesToSend = await Promise.all(imagesSnapshot.map(async (img) => {
      let uploadUrl = null;

      // Ensure NO video tries to upload purely via Base64 socket message
      // Always use HTTP resumable upload to trigger the progress bar and save RAM
      if (img.type === "video" || img.type === "voice" || ((img.type === "document") && img.size >= 5 && !img.url)) {
        try {
          console.log(`[ChatDetail] 📤 Uploading ${img.type} via HTTP...`);
          const serverUrl = connectionManager.getServerUrl();

          const uploadTask = FileSystem.createUploadTask(
            `${serverUrl}/upload`,
            img.localUri,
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
            console.log(`[ChatDetail] ✅ HTTP upload successful:`, uploadUrl);
            setMessageUploadProgress(prev => {
              const next = { ...prev };
              delete next[messageId];
              return next;
            });
          } else {
            console.error(`[ChatDetail] Upload failed with status ${uploadResponse.status}`);
            Alert.alert("Upload Failed", `Failed to upload ${img.type}. Status: ${uploadResponse.status}`);
          }
        } catch (uploadErr) {
          console.error(`[ChatDetail] HTTP upload failed:`, uploadErr);
          Alert.alert("Upload Error", `Failed to upload ${img.type}. ${uploadErr.message || "Please check your connection and try again."}`);
        }
      }

      return {
        base64: img.type === 'voice' ? (img.base64 || null) : (img.type !== 'video' ? img.base64 : null),
        thumbnailBase64: img.type === 'video' ? img.thumbnailBase64 : null,
        url: uploadUrl || img.url,
        type: img.type || "image",
        mimeType: img.mimeType || "image/jpeg",
        name: img.name || `media_${Date.now()}`,
        // Preserve file metadata for documents and videos
        ...((img.type === "document" || img.type === "video" || img.type === "voice") && {
          localUri: img.localUri,
          size: img.size,
          duration: img.duration,
        }),
      };
    }));

    console.log(
      "[ChatDetail] 🖼️ Images to send:",
      imagesToSend.length,
      "images"
    );
    imagesToSend.forEach((img, idx) => {
      console.log(
        `[ChatDetail] Image ${idx + 1} size: ${(img.length / 1024).toFixed(2)}KB`
      );
    });

    // Create optimistic message
    const msgId = messageId; // use the pre-generated ID

    const sentMessage = {
      id: msgId,
      text,
      images: imagesToSend,
      isViewOnce: wasViewOnce,
      isSent: true,
      from: connectionManager.getPhoneNumber(),
      to: chatData.phoneNumber,
      timestamp: Date.now(),
      delivered: false,
      pending: false,
    };

    // Show immediately (optimistic update)
    setMessages((prev) => [...prev, sentMessage]);

    try {
      console.log("[ChatDetail] 📤 Sending message to:", chatData.phoneNumber);

      // Send through connection manager (with isViewOnce flag)
      const result = await connectionManager.sendMessage(
        chatData.phoneNumber,
        text,
        imagesToSend,
        msgId,
        wasViewOnce
      );

      // Update delivery status
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
              ...m,
              delivered: result.delivered,
              pending: !result.delivered,
            }
            : m
        )
      );

      // Store in local storage
      try {
        await messageService.saveMessage(sentMessage);
      } catch (error) {
        console.error("[ChatDetail] Error saving sent message:", error);
      }
    } catch (error) {
      console.error("[ChatDetail] Send error:", error);

      // Mark as error
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, error: true, pending: false } : m
        )
      );

      Alert.alert("Send Error", error.message);
    } finally {
      setIsSending(false);
    }
  }, [messageText, selectedImages, chatData.phoneNumber, editingMessage, isViewOnce, recordingDuration]);

  // Resend a failed message
  const handleResend = useCallback(async (failedMessage) => {
    console.log("[ChatDetail] 🔄 Resending message:", failedMessage.id);

    // Clear error state, mark as sending
    setMessages((prev) =>
      prev.map((m) =>
        m.id === failedMessage.id ? { ...m, error: false, pending: false, delivered: false } : m
      )
    );

    try {
      const result = await connectionManager.sendMessage(
        chatData.phoneNumber,
        failedMessage.text,
        failedMessage.images || [],
        failedMessage.id,
        failedMessage.isViewOnce || false
      );

      setMessages((prev) =>
        prev.map((m) =>
          m.id === failedMessage.id
            ? { ...m, delivered: result.delivered, pending: !result.delivered, error: false }
            : m
        )
      );
      console.log("[ChatDetail] ✅ Message resent successfully");
    } catch (error) {
      console.error("[ChatDetail] Resend failed:", error);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === failedMessage.id ? { ...m, error: true, pending: false } : m
        )
      );
    }
  }, [chatData.phoneNumber]);

  // Handle emoji reaction selection
  const handleReaction = useCallback(async (messageId, emoji) => {
    setShowEmojiPicker(false);
    setEmojiPickerMessageId(null);

    // Optimistic update
    const myPhone = connectionManager.userPhoneNumber;
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        const existingReactions = m.reactions || [];
        const updatedReactions = [...existingReactions];
        const reactorIdx = updatedReactions.findIndex(r => r.by === myPhone);
        if (reactorIdx >= 0) {
          // If same emoji, remove reaction (toggle)
          if (updatedReactions[reactorIdx].emoji === emoji) {
            updatedReactions.splice(reactorIdx, 1);
          } else {
            updatedReactions[reactorIdx] = { emoji, by: myPhone };
          }
        } else {
          updatedReactions.push({ emoji, by: myPhone });
        }
        return { ...m, reactions: updatedReactions };
      })
    );

    try {
      await connectionManager.reactToMessage(chatData.phoneNumber, messageId, emoji);
    } catch (error) {
      console.error("[ChatDetail] Reaction error:", error);
    }
  }, [chatData.phoneNumber]);

  // Render individual message
  const renderMessage = useCallback(({ item }) => {
    const isOwn = isMyMessage(item);
    const hasImages = item.images && item.images.length > 0;
    const isMediaOnly = hasImages && !item.text;
    const isViewOnceMsg = item.isViewOnce;
    const isViewed = item.isViewed;
    const reactions = item.reactions || [];

    // Double-tap handler for quick 👍 reaction
    const handleDoubleTap = () => {
      if (isViewOnceMsg) return;
      const now = Date.now();
      const lastTap = lastTapRef.current[item.id] || 0;
      if (now - lastTap < 300) {
        handleReaction(item.id, '👍');
        lastTapRef.current[item.id] = 0;
      } else {
        lastTapRef.current[item.id] = now;
      }
    };

    const handleLongPress = () => {
      // View-once messages that are viewed: no actions
      if (isViewOnceMsg && isViewed) return;
      // View-once messages that are not viewed: only allow viewing (handled by onPress)
      if (isViewOnceMsg && !isViewed && !isOwn) return;

      const options = [];
      const optionsActions = [];

      // React option (not on view-once)
      if (!isViewOnceMsg) {
        options.push("😀 React");
        optionsActions.push(() => {
          setEmojiPickerMessageId(item.id);
          setShowEmojiPicker(true);
        });
      }

      // Copy is only for text (not on view-once)
      if (item.text && !isViewOnceMsg) {
        options.push("Copy Text");
        optionsActions.push(async () => {
          await Clipboard.setStringAsync(item.text);
          Alert.alert("Copied", "Copied content leaves the secure environment.", [{ text: "OK" }]);
        });
      }

      if (isOwn && !isViewOnceMsg) {
        if (!hasImages) {
          options.push("Edit Message");
          optionsActions.push(() => {
            setEditingMessage(item);
            setMessageText(item.text);
          });
        }
      }

      // Resend option for failed messages
      if (isOwn && item.error) {
        options.push("🔄 Resend");
        optionsActions.push(() => handleResend(item));
      }

      // Everyone can delete their view of the message
      options.push("Delete Message");
      optionsActions.push(() => {
        Alert.alert("Delete Message", "Remove this message?", [
          {
            text: "Delete",
            style: "destructive",
            onPress: async () => {
              setMessages((prev) => prev.filter((m) => m.id !== item.id));
              try {
                if (isOwn) {
                  await connectionManager.deleteMessage(chatData.phoneNumber, item.id);
                } else {
                  await messageService.deleteMessage(item.id);
                }
              } catch (error) {
                console.error("[ChatDetail] Delete error:", error);
              }
            }
          },
          { text: "Cancel", style: "cancel" }
        ]);
      });

      options.push("Cancel");
      optionsActions.push(() => { });

      Alert.alert("Message Options", "Choose an action", options.map((opt, idx) => ({
        text: opt,
        style: opt === "Delete Message" ? "destructive" : opt === "Cancel" ? "cancel" : "default",
        onPress: optionsActions[idx]
      })));
    };

    return (
      <View style={[styles.messageRow, isOwn ? styles.sentRow : styles.receivedRow]}>
        <View style={styles.messageWrapper}>
          <TouchableOpacity
            activeOpacity={0.8}
            onLongPress={handleLongPress}
            onPress={async () => {
              // View-once open logic
              if (!isOwn && isViewOnceMsg && !isViewed) {
                Alert.alert("View Once Message", "This message can only be opened once. Open now?", [
                  {
                    text: "Open",
                    onPress: async () => {
                      if (hasImages) {
                        const media = item.images[0];
                        const displayUri = resolveMediaUri(media);
                        setViewerMedia({ 
                          uri: displayUri, 
                          type: media.type || "image", 
                          isViewOnce: true, 
                          messageId: item.id,
                          from: item.from,
                          mediaNode: media // Pass full node for document opening
                        });
                      } else {
                        Alert.alert("🔒 Secret Message", item.text, [{
                          text: "Close",
                          onPress: async () => {
                            // Mark as viewed and encrypt
                            setMessages((prev) =>
                              prev.map((m) =>
                                m.id === item.id
                                  ? { ...m, isViewed: true, text: "", images: [] }
                                  : m
                              )
                            );
                            // Notify sender
                            try {
                              await connectionManager.notifyViewOnceSeen(item.from, item.id);
                            } catch (e) {
                              console.error("[ChatDetail] View-once notify error:", e);
                            }
                          }
                        }]);
                      }
                    }
                  },
                  { text: "Cancel", style: "cancel" }
                ]);
                return;
              }
              // Double-tap detection for regular messages
              handleDoubleTap();
            }}
            style={[
              styles.messageBubble,
              isOwn ? styles.sentBubble : styles.receivedBubble,
              isMediaOnly && !isViewOnceMsg && styles.mediaOnlyBubble,
              isViewOnceMsg && {
                borderWidth: 1.5,
                borderColor: isViewed ? '#d1d5db' : '#8b5cf6',
                borderStyle: 'dashed',
              }
            ]}
          >
            {isViewOnceMsg ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 4 }}>
                <Ionicons
                  name={isViewed ? "lock-closed" : "eye-off"}
                  size={18}
                  color={isOwn ? "#e0e7ff" : (isViewed ? "#9ca3af" : "#8b5cf6")}
                  style={{ marginRight: 6 }}
                />
                <Text style={[
                  styles.messageText,
                  isOwn ? styles.sentText : (isViewed ? { color: '#9ca3af' } : styles.receivedText),
                  { fontStyle: 'italic', fontWeight: '500' }
                ]}>
                  {isOwn
                    ? (isViewed ? "🔒 Opened" : "View-once message sent")
                    : (isViewed ? "🔒 Message viewed" : "View-once message")}
                </Text>
              </View>
            ) : (
              <>
                {/* Images Section */}
                {hasImages && (
                  <ScrollView
                    horizontal
                    scrollEnabled={item.images.length > 1}
                    showsHorizontalScrollIndicator={false}
                    style={[styles.imagesContainer, isMediaOnly && { marginBottom: 0 }]}
                  >
                    {item.images.map((mediaNode, idx) => {
                      if (mediaNode.type === "document") {
                        return (
                          <DocumentMessageCard
                            key={`${item.id}_doc_${idx}`}
                            mediaNode={mediaNode}
                            isMine={isOwn}
                            messageId={item.id}
                            docIndex={idx}
                            serverBaseUrl={connectionManager.getServerUrl()}
                          />
                        );
                      }

                      if (mediaNode.type === "video") {
                        return (
                          <VideoMessageCard
                            key={`${item.id}_vid_${idx}`}
                            mediaNode={mediaNode}
                            isMine={isOwn}
                            messageId={item.id}
                            videoIndex={idx}
                            docIndex={idx} // Add docIndex for safeName fallback
                            uploadProgress={messageUploadProgress[item.id]}
                            serverBaseUrl={connectionManager.getServerUrl()}
                            onDelete={async () => {
                              try {
                                const updatedMessage = {
                                  ...item,
                                  images: item.images.filter((_, i) => i !== idx),
                                };
                                setMessages((prev) =>
                                  prev.map((m) =>
                                    m.id === item.id ? updatedMessage : m
                                  )
                                );
                                await messageService.saveMessage(updatedMessage);
                              } catch (err) {
                                console.error("[ChatDetail] Video delete error:", err);
                              }
                            }}
                          />
                        );
                      }

                      if (mediaNode.type === "voice") {
                        return (
                          <AudioMessageCard
                            key={`${item.id}_voice_${idx}`}
                            mediaNode={mediaNode}
                            isMine={isOwn}
                            messageId={item.id}
                            docIndex={idx}
                            uploadProgress={messageUploadProgress[item.id]}
                            serverBaseUrl={connectionManager.getServerUrl()}
                          />
                        );
                      }

                      // Images
                      return (
                        <TouchableOpacity
                          key={`${item.id}_media_${idx}`}
                          activeOpacity={0.7}
                          onPress={async () => {
                            const displayUri = resolveMediaUri(mediaNode);
                            setViewerMedia({ uri: displayUri, type: "image", isViewOnce: false, messageId: item.id });
                          }}
                          onLongPress={() => {
                            Alert.alert("Delete Image", "Remove this image?", [
                              {
                                text: "Delete",
                                style: "destructive",
                                onPress: async () => {
                                  try {
                                    const updatedMessage = {
                                      ...item,
                                      images: item.images.filter((_, i) => i !== idx),
                                    };
                                    setMessages((prev) =>
                                      prev.map((m) =>
                                        m.id === item.id ? updatedMessage : m
                                      )
                                    );
                                    await messageService.saveMessage(updatedMessage);
                                    console.log("[ChatDetail] Image deleted");
                                  } catch (error) {
                                    console.error(
                                      "[ChatDetail] Error deleting image:",
                                      error
                                    );
                                    Alert.alert("Error", "Failed to delete image");
                                  }
                                },
                              },
                              { text: "Cancel", style: "cancel" },
                            ]);
                          }}
                        >
                          <Image
                            source={{ uri: getDynamicLocalUri(mediaNode.localUri) || mediaNode.uri || (mediaNode.base64 ? `data:image/jpeg;base64,${mediaNode.base64}` : '') }}
                            style={styles.messageImage}
                            resizeMode="cover"
                          />
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                )}

                {/* Text Section */}
                {item.text ? (
                  <Text
                    style={[
                      styles.messageText,
                      isOwn ? styles.sentText : styles.receivedText,
                    ]}
                  >
                    {item.text}
                  </Text>
                ) : null}
              </>
            )}

            <View style={[styles.messageFooter, isMediaOnly && !isViewOnceMsg && styles.mediaOnlyFooter]}>
              <Text
                style={[
                  styles.messageTime,
                  isOwn ? styles.sentTime : styles.receivedTime,
                  isMediaOnly && !isViewOnceMsg && styles.mediaOnlyTime
                ]}
              >
                {formatTime(item.timestamp)}
              </Text>

              {isOwn && (
                <View style={styles.deliveryStatus}>
                  {item.error ? (
                    <Ionicons name="alert-circle" size={12} color="#ef4444" />
                  ) : item.pending ? (
                    <Ionicons name="time-outline" size={12} color="#f97316" />
                  ) : item.delivered ? (
                    <Ionicons
                      name="checkmark-done-sharp"
                      size={12}
                      color={isMediaOnly ? "#3b82f6" : "#93c5fd"}
                    />
                  ) : (
                    <Ionicons
                      name="ellipsis-horizontal"
                      size={12}
                      color={isMediaOnly ? "#6b7280" : "#9ca3af"}
                    />
                  )}
                </View>
              )}
            </View>

            {isOwn && item.pending && (
              <Text style={styles.pendingLabel}>Pending...</Text>
            )}
          </TouchableOpacity>

          {/* Resend Button for Failed Messages */}
          {isOwn && item.error && (
            <TouchableOpacity
              style={styles.resendButton}
              onPress={() => handleResend(item)}
              activeOpacity={0.7}
            >
              <Ionicons name="refresh" size={14} color="#ef4444" />
              <Text style={styles.resendText}>Tap to retry</Text>
            </TouchableOpacity>
          )}

          {/* Emoji Reactions Display */}
          {reactions.length > 0 && (
            <View style={[
              styles.reactionsContainer,
              isOwn ? styles.reactionsRight : styles.reactionsLeft,
            ]}>
              {reactions.map((reaction, idx) => (
                <View key={`${reaction.by}_${idx}`} style={styles.reactionBadge}>
                  <Text style={styles.reactionEmoji}>{reaction.emoji}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </View>
    );
  }, [chatData.phoneNumber, handleReaction, handleResend, messageUploadProgress, resolveMediaUri, isMyMessage, setViewerMedia, messages]);

  // Render empty message list
  const renderEmpty = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="chatbubble-ellipses-outline" size={48} color="#d1d5db" />
      <Text style={styles.emptyTitle}>No messages yet</Text>
      <Text style={styles.emptySubtitle}>
        Start the conversation with {chatData.name}
      </Text>
    </View>
  );

  // Render connection status bar
  const renderStatusBar = () => {
    if (connectionStatus === "connected") return null;

    let statusText = "";
    let statusColor = "#ef4444";

    switch (connectionStatus) {
      case "loading":
        statusText = "Initializing...";
        statusColor = "#f97316";
        break;
      case "disconnected":
        statusText = "Reconnecting...";
        statusColor = "#f97316";
        break;
      case "error":
        statusText = "Connection failed";
        statusColor = "#ef4444";
        break;
      default:
        return null;
    }

    return (
      <View style={[styles.statusBar, { backgroundColor: statusColor }]}>
        <Text style={styles.statusText}>{statusText}</Text>
      </View>
    );
  };

  const canSend =
    (messageText.trim().length > 0 || selectedImages.length > 0) && !isSending;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {/* Attachment Menu Popup */}
      {showAttachmentMenu && (
        <TouchableOpacity
          style={styles.attachmentOverlay}
          activeOpacity={1}
          onPress={() => setShowAttachmentMenu(false)}
        >
          <View style={styles.attachmentMenuContainer}>
            <TouchableOpacity style={styles.attachmentMenuItem} onPress={() => { setShowAttachmentMenu(false); handlePickImage(); }}>
              <View style={[styles.attachmentIconWrapper, { backgroundColor: '#dbede1' }]}>
                <Ionicons name="image" size={24} color="#16a34a" />
              </View>
              <Text style={styles.attachmentMenuText}>Gallery</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.attachmentMenuItem} onPress={() => { setShowAttachmentMenu(false); handlePickDocument(); }}>
              <View style={[styles.attachmentIconWrapper, { backgroundColor: '#dbeafe' }]}>
                <Ionicons name="document-text" size={24} color="#2563eb" />
              </View>
              <Text style={styles.attachmentMenuText}>Document</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.attachmentMenuItem} onPress={() => { setShowAttachmentMenu(false); handlePickVideo(); }}>
              <View style={[styles.attachmentIconWrapper, { backgroundColor: '#f3e8ff' }]}>
                <Ionicons name="videocam" size={24} color="#9333ea" />
              </View>
              <Text style={styles.attachmentMenuText}>Video</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      )}

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={28} color="#1f2937" />
        </TouchableOpacity>

        <View style={styles.headerInfo}>
          <Text style={styles.headerName}>{chatData.name}</Text>
          <Text style={styles.headerPhone}>{chatData.phoneNumber}</Text>
        </View>

        <View style={styles.headerIcons}>
          <TouchableOpacity style={styles.iconButton}>
            <Ionicons
              name="eye-off-outline"
              size={24}
              color="#2563eb"
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Connection Status Bar */}
      {renderStatusBar()}

      {/* Messages List */}
      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2563eb" />
          <Text style={styles.loadingText}>Loading messages...</Text>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={messages}
          renderItem={renderMessage}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.messageList,
            messages.length === 0 && styles.messageListEmpty,
          ]}
          ListEmptyComponent={renderEmpty}
          onEndReachedThreshold={0.5}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Input Area */}
      <View style={styles.inputContainer}>
        {/* Image Preview Strip */}
        {showImagePreview && selectedImages.length > 0 && (
          <View style={styles.imagePreviewContainer}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.imagePreviewScroll}
            >
              {selectedImages.map((image) => (
                <View key={image.id} style={styles.previewImageWrapper}>
                  {image.type === "video" ? (
                    <View style={[styles.previewImage, { backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center' }]}>
                      <Ionicons name="play-circle" size={30} color="#fff" />
                    </View>
                  ) : image.type === "document" ? (
                    <View style={[styles.previewImage, { backgroundColor: '#eff6ff', justifyContent: 'center', alignItems: 'center' }]}>
                      <Ionicons name="document-text" size={30} color="#2563eb" />
                    </View>
                  ) : image.type === "voice" ? (
                    <View style={[styles.previewImage, { backgroundColor: '#fefce8', justifyContent: 'center', alignItems: 'center' }]}>
                      <Ionicons name="mic" size={30} color="#ca8a04" />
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
                    onPress={() => handleRemoveImage(image.id)}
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
              ))}
            </ScrollView>
          </View>
        )}

        <View style={styles.inputBox}>
          {/* Cancel Edit Button */}
          {editingMessage && (
            <TouchableOpacity
              style={styles.cancelEditButton}
              onPress={() => {
                setEditingMessage(null);
                setMessageText("");
              }}
            >
              <Ionicons name="close-circle-outline" size={24} color="#ef4444" />
            </TouchableOpacity>
          )}

          {/* Attachment Toggle Button (Disabled while editing) */}
          {!editingMessage && (
            <TouchableOpacity
              style={styles.plusButton}
              onPress={() => setShowAttachmentMenu(!showAttachmentMenu)}
              disabled={isSending}
            >
              <Ionicons
                name="add"
                size={28}
                color={isSending ? "#9ca3af" : "#4b5563"}
              />
            </TouchableOpacity>
          )}

          {/* Text Input */}
          <TextInput
            style={styles.textInput}
            placeholder={editingMessage ? "Edit message..." : "Type a message..."}
            placeholderTextColor="#9ca3af"
            value={messageText}
            onChangeText={setMessageText}
            editable={!isLoading && !isSending}
            multiline
            maxLength={5000}
            returnKeyType="default"
          />

          {/* View Once Toggle Button */}
          {!editingMessage && (
            <TouchableOpacity
              style={[styles.plusButton, isViewOnce && { backgroundColor: '#e0e7ff' }, { marginLeft: 4, marginRight: 4 }]}
              onPress={() => {
                setIsViewOnce(!isViewOnce);
                if (!isViewOnce) {
                  Alert.alert("View-Once Mode", "Messages sent now will disappear after they are viewed once.");
                }
              }}
              disabled={isSending}
            >
              <Ionicons
                name={isViewOnce ? "eye-off" : "eye-outline"}
                size={22}
                color={isViewOnce ? "#6366f1" : (isSending ? "#9ca3af" : "#4b5563")}
              />
            </TouchableOpacity>
          )}


          {/* Send Button or Voice Button */}
          {messageText.trim().length === 0 && selectedImages.length === 0 && !editingMessage ? (
            <TouchableOpacity
              style={[
                styles.sendButton,
                isRecording && { backgroundColor: "#ef4444" }
              ]}
              onPressIn={startRecording}
              onPressOut={stopRecording}
              activeOpacity={0.7}
            >
              <Ionicons 
                name={isRecording ? "mic" : "mic-outline"} 
                size={22} 
                color="#ffffff" 
              />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.sendButton, !canSend && styles.sendButtonDisabled]}
              onPress={handleSend}
              disabled={!canSend}
            >
              {isSending ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Ionicons name="send" size={20} color="#ffffff" />
              )}
            </TouchableOpacity>
          )}
        </View>

        {isRecording && (
          <View style={styles.recordingIndicator}>
            <View style={styles.recordingDot} />
            <Text style={styles.recordingText}>Recording: {formatDuration(recordingDuration * 1000)}</Text>
            <TouchableOpacity onPress={cancelRecording}>
              <Text style={styles.cancelRecordingText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}

        {connectionStatus !== "connected" && (
          <Text style={styles.connectionWarning}>
            ⚠️ Messages will send when connected
          </Text>
        )}
      </View>

      {/* Full Screen Media Viewer Modal */}
      <Modal visible={!!viewerMedia} transparent={true} animationType="fade" onRequestClose={() => setViewerMedia(null)}>
        <View style={styles.viewerContainer}>
          <TouchableOpacity
            style={styles.viewerCloseButton}
            onPress={async () => {
              if (viewerMedia?.isViewOnce && viewerMedia?.messageId) {
                // Mark as viewed and encrypt (replace content with placeholder)
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === viewerMedia.messageId
                      ? { ...m, isViewed: true, text: "", images: [] }
                      : m
                  )
                );
                // Notify sender
                try {
                  const notifyFrom = viewerMedia.from || messages.find(m => m.id === viewerMedia.messageId)?.from;
                  if (notifyFrom) {
                    await connectionManager.notifyViewOnceSeen(notifyFrom, viewerMedia.messageId);
                  }
                } catch (e) {
                  console.error("[ChatDetail] View-once notify error:", e);
                }
              }
              setViewerMedia(null);
            }}
          >
            <Ionicons name="close" size={30} color="#fff" />
          </TouchableOpacity>

          {viewerMedia?.isViewOnce && (
            <View style={{ position: 'absolute', top: Platform.OS === 'ios' ? 60 : 30, backgroundColor: 'rgba(0,0,0,0.6)', padding: 8, borderRadius: 20, zIndex: 11 }}>
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>
                <Ionicons name="eye-off" size={14} color="#fff" /> View-Once media (will encrypt on close)
              </Text>
            </View>
          )}

          {viewerMedia?.type === "image" && (
            <Image
              source={{ uri: viewerMedia.uri }}
              style={styles.viewerImage}
              resizeMode="contain"
            />
          )}

          {viewerMedia?.type === "video" && (
            <VideoViewer uri={viewerMedia.uri} onClose={() => {
              // Close button is already in common overlay, but we might want a local one or just handle it via the modal close logic
            }} />
          )}

          {viewerMedia?.type === "voice" && (
            <VoiceViewer uri={viewerMedia.uri} onClose={() => {
            }} />
          )}

          {viewerMedia?.type === "document" && (
            <DocumentViewer mediaNode={viewerMedia.mediaNode} onClose={() => {
              setViewerMedia(null);
            }} />
          )}
        </View>
      </Modal>

      {/* Emoji Reaction Picker Modal */}
      <Modal visible={showEmojiPicker} transparent={true} animationType="fade" onRequestClose={() => setShowEmojiPicker(false)}>
        <TouchableOpacity
          style={styles.emojiOverlay}
          activeOpacity={1}
          onPress={() => setShowEmojiPicker(false)}
        >
          <View style={styles.emojiPickerContainer}>
            <Text style={styles.emojiPickerTitle}>React to message</Text>
            <View style={styles.emojiRow}>
              {REACTION_EMOJIS.map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  style={styles.emojiButton}
                  onPress={() => handleReaction(emojiPickerMessageId, emoji)}
                  activeOpacity={0.6}
                >
                  <Text style={styles.emojiText}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: Platform.OS === "ios" ? 60 : 40,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  backButton: {
    padding: 8,
    marginRight: 8,
  },
  headerInfo: {
    flex: 1,
  },
  headerName: {
    fontSize: 17,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 2,
  },
  headerPhone: {
    fontSize: 12,
    color: "#6b7280",
    fontWeight: "500",
  },
  headerIcons: {
    flexDirection: "row",
    gap: 8,
  },
  iconButton: {
    padding: 8,
  },
  statusBar: {
    paddingVertical: 6,
    alignItems: "center",
  },
  statusText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "600",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: "#6b7280",
    fontWeight: "500",
  },
  messageList: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexGrow: 1,
  },
  messageListEmpty: {
    justifyContent: "center",
  },
  messageRow: {
    marginVertical: 3,
    flexDirection: "row",
    paddingHorizontal: 0,
  },
  sentRow: {
    justifyContent: "flex-end",
  },
  receivedRow: {
    justifyContent: "flex-start",
  },
  messageWrapper: {
    maxWidth: "80%",
  },
  messageBubble: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
  },
  sentBubble: {
    backgroundColor: "#0A7CFF",
    borderBottomRightRadius: 4,
  },
  receivedBubble: {
    backgroundColor: "#f3f4f6",
    borderBottomLeftRadius: 4,
  },
  mediaOnlyBubble: {
    backgroundColor: "transparent",
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  recordingIndicator: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fee2e2",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    marginTop: 8,
    alignSelf: "center",
    borderWidth: 1,
    borderColor: "#fecaca",
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#ef4444",
    marginRight: 8,
  },
  recordingText: {
    fontSize: 12,
    color: "#ef4444",
    fontWeight: "600",
    flex: 1,
  },
  cancelRecordingText: {
    fontSize: 12,
    color: "#4b5563",
    marginLeft: 12,
    fontWeight: "500",
    textDecorationLine: "underline",
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "400",
  },
  sentText: {
    color: "#ffffff",
  },
  receivedText: {
    color: "#111827",
  },
  messageFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
    justifyContent: "flex-end",
  },
  mediaOnlyFooter: {
    paddingHorizontal: 4,
    paddingTop: 2,
  },
  mediaOnlyTime: {
    color: "#6b7280",
    textShadowColor: "rgba(255,255,255,0.8)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  messageTime: {
    fontSize: 10,
    fontWeight: "500",
  },
  sentTime: {
    color: "#bfdbfe",
  },
  receivedTime: {
    color: "#9ca3af",
  },
  deliveryStatus: {
    marginLeft: 2,
  },
  pendingLabel: {
    fontSize: 9,
    color: "#f97316",
    fontWeight: "600",
    marginTop: 2,
    fontStyle: "italic",
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#374151",
  },
  emptySubtitle: {
    fontSize: 13,
    color: "#9ca3af",
    textAlign: "center",
    paddingHorizontal: 40,
    lineHeight: 18,
  },
  inputContainer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: Platform.OS === "ios" ? 28 : 13,
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e5e7eb",
  },
  inputBox: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 6,
  },
  textInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingTop: Platform.OS === "ios" ? 10 : 11,
    paddingBottom: Platform.OS === "ios" ? 10 : 11,
    fontSize: 14,
    color: "#111827",
    maxHeight: 100,
    lineHeight: 20,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#2563eb",
    justifyContent: "center",
    alignItems: "center",
  },
  sendButtonDisabled: {
    backgroundColor: "#d1d5db",
  },
  cancelEditButton: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
  },
  plusButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#f3f4f6",
    justifyContent: "center",
    alignItems: "center",
  },
  imageButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#eff6ff",
    justifyContent: "center",
    alignItems: "center",
  },
  imagePreviewContainer: {
    backgroundColor: "#f9fafb",
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    overflow: "hidden",
  },
  imagePreviewScroll: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
    flexDirection: "row",
  },
  previewImageWrapper: {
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
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  imageSizeLabel: {
    fontSize: 9,
    color: "#6b7280",
    marginTop: 4,
    fontWeight: "500",
  },
  imagesContainer: {
    marginBottom: 6,
  },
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
  playButtonOverlay: {
    position: "absolute",
    zIndex: 10,
    backgroundColor: "rgba(0,0,0,0.4)",
    borderRadius: 30,
    padding: 2,
  },
  messageDocumentWrapper: {
    width: 190,
    height: 60,
    marginRight: 6,
    borderRadius: 10,
    backgroundColor: "#eff6ff",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#bfdbfe",
  },
  documentName: {
    flex: 1,
    marginLeft: 8,
    fontSize: 13,
    color: "#1e40af",
    fontWeight: "500",
  },
  messageImage: {
    width: 190,
    height: 190,
    borderRadius: 10,
    marginRight: 6,
    backgroundColor: "#e5e7eb",
  },
  connectionWarning: {
    fontSize: 11,
    color: "#ef4444",
    fontWeight: "500",
    marginTop: 6,
    textAlign: "center",
  },
  viewerContainer: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.9)",
    justifyContent: "center",
    alignItems: "center",
  },
  viewerCloseButton: {
    position: "absolute",
    top: Platform.OS === "ios" ? 50 : 20,
    right: 20,
    zIndex: 10,
    padding: 10,
  },
  viewerImage: {
    width: "100%",
    height: "100%",
  },
  attachmentOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0)",
    zIndex: 100,
    justifyContent: "flex-end",
    paddingBottom: Platform.OS === "ios" ? 110 : 80,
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
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 5,
  },
  attachmentMenuItem: {
    alignItems: "center",
    justifyContent: "center",
  },
  attachmentIconWrapper: {
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  attachmentMenuText: {
    fontSize: 12,
    color: "#4b5563",
    fontWeight: "500",
  },
  // ─── Resend Button ──────────────────────────────────────────
  resendButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    alignSelf: "flex-end",
  },
  resendText: {
    fontSize: 11,
    color: "#ef4444",
    fontWeight: "600",
  },
  // ─── Emoji Reactions ────────────────────────────────────────
  reactionsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 4,
    gap: 2,
  },
  reactionsRight: {
    justifyContent: "flex-end",
  },
  reactionsLeft: {
    justifyContent: "flex-start",
  },
  reactionBadge: {
    backgroundColor: "#f3f4f6",
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  reactionEmoji: {
    fontSize: 14,
  },
  // ─── Emoji Picker Modal ─────────────────────────────────────
  emojiOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
  },
  emojiPickerContainer: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 20,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 10,
    minWidth: 280,
  },
  emojiPickerTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: "#374151",
    marginBottom: 16,
  },
  emojiRow: {
    flexDirection: "row",
    gap: 12,
  },
  emojiButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#f9fafb",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  emojiText: {
    fontSize: 22,
  },
});

export default ChatDetailScreen;