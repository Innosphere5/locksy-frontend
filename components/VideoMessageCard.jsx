/**
 * VideoMessageCard.jsx
 *
 * Production-ready WhatsApp-style video message bubble.
 *
 * STATES:
 *   Sender (isMine=true):
 *     - Thumbnail preview (from asset uri) with play button overlay
 *     - Tap → opens full-screen inline video player (plays from localUri)
 *
 *   Receiver — video fits in payload (base64 present):
 *     - Shows thumbnail placeholder + play button
 *     - Tap → writes base64 to cache (progress bar for large files) → auto-plays
 *
 *   Receiver — no base64 (URL-based future support):
 *     - Shows download card → downloads via FileSystem.createDownloadResumable
 *     - True progress bar (real byte progress) → opens player after done
 *
 * OPTIMISATIONS:
 *   - Thumbnail is derived from the asset.uri (available on sender immediately)
 *   - Base64 write is done asynchronously; chunked progress feedback via ticks
 *   - Video is only loaded into <Video> component AFTER download completes (avoids
 *     mounting a heavy AV component for every cell in the FlatList)
 *   - Download state is managed inside the component (no prop-drilling / context)
 *   - localUri is cached on the mediaNode object so hot-reloads don't re-download
 */

import React, { useState, useRef, useCallback, useEffect, memo } from "react";
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    Alert,
    Platform,
    ActivityIndicator,
    Image,
    Modal,
    Dimensions,
    Animated,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { VideoView, useVideoPlayer } from "expo-video";
import * as FileSystem from "expo-file-system/legacy";
import { getDynamicLocalUri } from "../utils/mediaCache";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

// ─── Helpers ───────────────────────────────────────────────────────────────

/** Format seconds → "m:ss" */
const formatDuration = (seconds) => {
    if (!seconds || isNaN(seconds)) return "";
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
};

/** Return a safe filename from a mediaNode */
const safeName = (mediaNode, messageId, docIndex) => {
    const base = (mediaNode.name || `video_${messageId}_${docIndex}`)
        .replace(/[^a-zA-Z0-9._-]/g, "_");
    // Ensure it has a video extension for intent launchers
    if (!/\.(mp4|mov|mkv|webm|avi)$/i.test(base.toLowerCase())) return `${base}.mp4`;
    return base;
};

/** Ensure URI has a file:// prefix if it's a local path */
const ensureFileUri = (uri) => {
    if (!uri || typeof uri !== "string") return uri;
    if (uri.startsWith("file://") || uri.startsWith("http") || uri.startsWith("data:")) {
        return uri;
    }
    if (uri.startsWith("/")) return `file://${uri}`;
    return uri;
};

// ─── Download state machine ─────────────────────────────────────────────────
// idle → downloading → done
//                  ↘ error → idle

// ─── Component ──────────────────────────────────────────────────────────────

/** Build full URL for download/play: server returns path-only so receiver uses their own server base */
const resolveVideoUrl = (url, serverBaseUrl) => {
    if (!url) return null;
    if (url.startsWith("http://") || url.startsWith("https://")) return url;
    const base = (serverBaseUrl || "").replace(/\/$/, "");
    return base + (url.startsWith("/") ? url : "/" + url);
};

const VideoMessageCard = ({
    mediaNode,       // { uri, localUri, base64, name, mimeType, size, duration, url }
    isMine,
    messageId,
    docIndex,
    videoIndex,      // passed down by parent screens
    bubbleColor,     // pass parent bubble bg for seamless integration
    uploadProgress,  // 0-1 progress of the upload (for sender)
    serverBaseUrl,   // e.g. http://192.168.1.2:3000 — receiver uses this to open HTTP-uploaded video
    onDelete,
}) => {
    const existingUri = getDynamicLocalUri(mediaNode.localUri) || (isMine ? mediaNode.uri : null);

    const [dlState, setDlState] = useState(existingUri ? "done" : "idle");
    const [progress, setProgress] = useState(0);       // 0–1
    const [playerUri, setPlayerUri] = useState(existingUri);
    const [showPlayer, setShowPlayer] = useState(false);

    // Animated progress bar width
    const progressAnim = useRef(new Animated.Value(0)).current;
    const downloadResumable = useRef(null);
    const videoRef = useRef(null);

    // Sync anim value with progress state (Download or Upload)
    useEffect(() => {
        const p = isMine ? uploadProgress : progress;
        if (p !== undefined) {
            Animated.timing(progressAnim, {
                toValue: p,
                duration: 120,
                useNativeDriver: false,
            }).start();
        }
    }, [progress, uploadProgress, isMine]);

    // Verify file existence on mount (especially for receivers who might have invalid localUri)
    useEffect(() => {
        const verifyFile = async () => {
            const uri = getDynamicLocalUri(mediaNode.localUri) || (isMine ? mediaNode.uri : null);
            if (uri && !uri.startsWith('http') && !uri.startsWith('data:')) {
                const info = await FileSystem.getInfoAsync(ensureFileUri(uri));
                if (!info.exists) {
                    console.log("[VideoCard] File not found at:", uri, "Resetting to idle.");
                    setDlState("idle");
                    setPlayerUri(null);
                } else {
                    setDlState("done");
                    setPlayerUri(ensureFileUri(uri));
                }
            } else if (!uri) {
                setDlState("idle");
                setPlayerUri(null);
            }
        };
        verifyFile();
    }, [mediaNode.localUri]);

    // Cleanup download if component unmounts mid-download
    useEffect(() => {
        return () => {
            if (downloadResumable.current) {
                downloadResumable.current.pauseAsync?.().catch(() => { });
            }
        };
    }, []);

    // ── Open full-screen player ───────────────────────────────────────────────
    const openPlayer = useCallback((uri) => {
        if (!uri) return;
        const safeUri = ensureFileUri(uri);
        setPlayerUri(safeUri);
        setShowPlayer(true);
    }, []);

    // ── Write base64 payload to cache ─────────────────────────────────────────
    const writeBase64 = useCallback(async (base64, destUri) => {
        const totalLen = base64.length;
        const CHUNK_CHARS = 300 * 1024; // ~225KB binary per tick (base64 is ~4/3x)

        if (totalLen <= CHUNK_CHARS) {
            await FileSystem.writeAsStringAsync(destUri, base64, {
                encoding: FileSystem.EncodingType.Base64,
            });
            setProgress(1);
        } else {
            // Animate progress while the JS thread is free between ticks
            const ticks = Math.ceil(totalLen / CHUNK_CHARS);
            for (let i = 0; i < ticks; i++) {
                setProgress((i + 1) / ticks);
                // Yield so RN can flush UI updates
                await new Promise((r) => requestAnimationFrame(r));
            }
            // Write the full file in one system call (fastest approach)
            await FileSystem.writeAsStringAsync(destUri, base64, {
                encoding: FileSystem.EncodingType.Base64,
            });
            setProgress(1);
        }
    }, []);

    const handleTap = useCallback(async () => {
        if (dlState === "downloading") {
            try {
                if (downloadResumable.current) {
                    await downloadResumable.current.pauseAsync();
                }
            } catch (e) { }
            setDlState("idle");
            setProgress(0);
            return;
        }

        const separator = FileSystem.cacheDirectory.endsWith('/') ? '' : '/';
        const destUri = `${FileSystem.cacheDirectory}${separator}${safeName(mediaNode, messageId, docIndex ?? videoIndex)}`;

        // Already downloaded — open immediately (but verify it still exists)
        if (dlState === "done") {
            const targetUri = playerUri || getDynamicLocalUri(mediaNode.localUri) || destUri;
            const info = await FileSystem.getInfoAsync(targetUri);
            if (info.exists) {
                openPlayer(targetUri);
                return;
            }
            // File was deleted from cache, reset and download again
            setDlState("idle");
            setPlayerUri(null);
        }

        // Nothing to download from
        if (!mediaNode.base64 && !mediaNode.url) {
            Alert.alert("Unavailable", "Video data is not available. Waiting for upload to finish.");
            return;
        }

        setDlState("downloading");
        setProgress(0);

        const downloadUrl = resolveVideoUrl(mediaNode.url, serverBaseUrl);

        try {
            if (mediaNode.base64) {
                await writeBase64(mediaNode.base64, destUri);
                mediaNode.localUri = destUri;
                setPlayerUri(destUri);
                setDlState("done");
            } else if (downloadUrl) {
                downloadResumable.current = FileSystem.createDownloadResumable(
                    downloadUrl,
                    destUri,
                    {},
                    ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
                        if (totalBytesExpectedToWrite > 0) {
                            setProgress(totalBytesWritten / totalBytesExpectedToWrite);
                        }
                    }
                );
                const result = await downloadResumable.current.downloadAsync();
                if (result?.uri) {
                    if (result.status && result.status !== 200) {
                        try { await FileSystem.deleteAsync(result.uri, { idempotent: true }); } catch (e) { }
                        throw new Error(`Server returned status ${result.status}`);
                    }
                    mediaNode.localUri = result.uri;
                    setPlayerUri(result.uri);
                    setDlState("done");
                }
            }
        } catch (err) {
            console.error("[VideoCard] Download error:", err);
            setDlState("idle");
            setProgress(0);
            Alert.alert("Download Failed", "Could not download the video. Please try again.");
        }
    }, [dlState, playerUri, mediaNode, messageId, docIndex, writeBase64, openPlayer, serverBaseUrl]);

    // ── Sender tap (already has localUri) ────────────────────────────────────
    const handleSenderTap = useCallback(async () => {
        const uri = getDynamicLocalUri(mediaNode.localUri) || mediaNode.uri;
        if (uri) {
            const safeUri = ensureFileUri(uri);
            const info = await FileSystem.getInfoAsync(safeUri);
            if (info.exists) {
                openPlayer(safeUri);
            } else {
                Alert.alert("File Not Found", "This video could not be located on your device.");
            }
        }
    }, [mediaNode, openPlayer]);

    // ─── Derived visual values ────────────────────────────────────────────────
    const isDownloading = dlState === "downloading";
    const isDone = dlState === "done";
    const thumbnailUri = mediaNode.thumbnailUri
        || (mediaNode.thumbnailBase64 ? `data:image/jpeg;base64,${mediaNode.thumbnailBase64}` : null)
        || getDynamicLocalUri(mediaNode.localUri)
        || (isMine ? mediaNode.uri : null);
    const duration = mediaNode.duration; // seconds

    // ─── Render ────────────────────────────────────────────────────────────────
    return (
        <>
            <TouchableOpacity
                activeOpacity={0.85}
                style={styles.wrapper}
                onPress={isMine ? handleSenderTap : handleTap}
                onLongPress={() => {
                    if (onDelete) {
                        Alert.alert("Delete Video", "Remove this video?", [
                            {
                                text: "Delete",
                                style: "destructive",
                                onPress: onDelete,
                            },
                            { text: "Cancel", style: "cancel" }
                        ]);
                    }
                }}
            >
                {/* Thumbnail / background */}
                <View style={styles.thumbContainer}>
                    {thumbnailUri ? (
                        <Image
                            source={{ uri: thumbnailUri }}
                            style={styles.thumbnail}
                            resizeMode="cover"
                        />
                    ) : (
                        <View style={[styles.thumbnail, styles.thumbnailPlaceholder]}>
                            <Ionicons name="videocam" size={28} color="rgba(255,255,255,0.5)" />
                        </View>
                    )}

                    {/* Dark gradient overlay */}
                    <View style={styles.overlay} />

                    {/* Progress bar (receiver downloading OR sender uploading) */}
                    {((!isMine && isDownloading) || (isMine && uploadProgress > 0 && uploadProgress < 1)) && (
                        <View style={styles.progressContainer}>
                            <Animated.View
                                style={[
                                    styles.progressBar,
                                    isMine && { backgroundColor: "#10b981" }, // Green for upload
                                    {
                                        width: progressAnim.interpolate({
                                            inputRange: [0, 1],
                                            outputRange: ["0%", "100%"],
                                        }),
                                    },
                                ]}
                            />
                        </View>
                    )}

                    {/* Centre icon */}
                    <View style={styles.centreIcon}>
                        {isMine ? (
                            uploadProgress > 0 && uploadProgress < 1 ? (
                                <ActivityIndicator size="large" color="#10b981" />
                            ) : (
                                <View style={styles.playCircle}>
                                    <Ionicons name="play" size={22} color="#fff" style={{ marginLeft: 2 }} />
                                </View>
                            )
                        ) : isDone ? (
                            <View style={styles.playCircle}>
                                <Ionicons name="play" size={22} color="#fff" style={{ marginLeft: 2 }} />
                            </View>
                        ) : isDownloading ? (
                            <View style={styles.downloadCircle}>
                                <Ionicons name="close" size={24} color="#fff" />
                            </View>
                        ) : (
                            <View style={styles.downloadCircle}>
                                <Ionicons name="download-outline" size={24} color="#fff" />
                            </View>
                        )}
                    </View>

                    {/* Duration badge (top-right) */}
                    {!!duration && (
                        <View style={styles.durationBadge}>
                            <Ionicons name="time-outline" size={10} color="#fff" />
                            <Text style={styles.durationText}>{formatDuration(duration)}</Text>
                        </View>
                    )}

                    {/* File size badge (bottom-left) */}
                    {!isMine && !isDone && mediaNode.size > 0 && (
                        <View style={styles.sizeBadge}>
                            <Text style={styles.sizeText}>
                                {mediaNode.size < 1 ? `${(mediaNode.size * 1024).toFixed(0)} KB` : `${mediaNode.size.toFixed(1)} MB`}
                            </Text>
                        </View>
                    )}
                </View>
            </TouchableOpacity>

            {/* ── Full-screen video player modal ─────────────────────────────────── */}
            <Modal
                visible={showPlayer}
                transparent
                animationType="fade"
                onRequestClose={() => setShowPlayer(false)}
                statusBarTranslucent
            >
                <VideoPlayerModal uri={playerUri} onClose={() => setShowPlayer(false)} />
            </Modal>
        </>
    );
};

// ─── Styles ──────────────────────────────────────────────────────────────────

const THUMB_W = 200;
const THUMB_H = 150;

const styles = StyleSheet.create({
    wrapper: {
        marginBottom: 4,
        marginRight: 4,
    },
    thumbContainer: {
        width: THUMB_W,
        height: THUMB_H,
        borderRadius: 12,
        overflow: "hidden",
        backgroundColor: "#0a0a0a",
    },
    thumbnail: {
        width: "100%",
        height: "100%",
    },
    thumbnailPlaceholder: {
        backgroundColor: "#1c1c2e",
        justifyContent: "center",
        alignItems: "center",
    },
    overlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: "rgba(0,0,0,0.28)",
    },
    centreIcon: {
        ...StyleSheet.absoluteFillObject,
        justifyContent: "center",
        alignItems: "center",
    },
    playCircle: {
        width: 52,
        height: 52,
        borderRadius: 26,
        backgroundColor: "rgba(0,0,0,0.55)",
        borderWidth: 2,
        borderColor: "rgba(255,255,255,0.85)",
        justifyContent: "center",
        alignItems: "center",
    },
    downloadCircle: {
        width: 52,
        height: 52,
        borderRadius: 26,
        backgroundColor: "rgba(37,99,235,0.75)",
        borderWidth: 2,
        borderColor: "rgba(255,255,255,0.8)",
        justifyContent: "center",
        alignItems: "center",
    },
    progressContainer: {
        position: "absolute",
        bottom: 0,
        left: 0,
        right: 0,
        height: 4,
        backgroundColor: "rgba(255,255,255,0.2)",
    },
    progressBar: {
        height: 4,
        backgroundColor: "#60a5fa",
        borderRadius: 2,
    },
    durationBadge: {
        position: "absolute",
        top: 8,
        right: 8,
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        backgroundColor: "rgba(0,0,0,0.55)",
        borderRadius: 8,
        paddingHorizontal: 6,
        paddingVertical: 3,
    },
    durationText: {
        fontSize: 10,
        color: "#fff",
        fontWeight: "600",
    },
    sizeBadge: {
        position: "absolute",
        bottom: 10,
        left: 8,
        backgroundColor: "rgba(0,0,0,0.55)",
        borderRadius: 6,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    sizeText: {
        fontSize: 10,
        color: "#fff",
        fontWeight: "600",
    },
    // Player modal
    playerBg: {
        flex: 1,
        backgroundColor: "#000",
        justifyContent: "center",
        alignItems: "center",
    },
    playerClose: {
        position: "absolute",
        top: Platform.OS === "ios" ? 56 : 36,
        right: 20,
        zIndex: 10,
        backgroundColor: "rgba(0,0,0,0.5)",
        borderRadius: 20,
        padding: 4,
    },
    player: {
        width: SCREEN_WIDTH,
        height: SCREEN_WIDTH * (9 / 16),
    },
    bufferingOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: "rgba(0,0,0,0.6)",
        justifyContent: "center",
        alignItems: "center",
        zIndex: 5,
    },
    bufferingText: {
        color: "#fff",
        marginTop: 10,
        fontSize: 14,
    },
});

// ─── Sub-component for Player (with buffering UX for long videos) ─────────────
const VideoPlayerModal = ({ uri, onClose }) => {
    const [isBuffering, setIsBuffering] = useState(true);
    const player = useVideoPlayer({ uri: ensureFileUri(uri) }, (p) => {
        p.play();
    });

    // Perceived UX: Only show buffering if video actually takes time to load
    // useVideoPlayer handles buffering internally, but we keep a small indicator
    // that hides when the player is ready or after a shorter timeout if static.
    useEffect(() => {
        const t = setTimeout(() => setIsBuffering(false), 800);
        return () => clearTimeout(t);
    }, [uri]);

    return (
        <View style={styles.playerBg}>
            <TouchableOpacity
                style={styles.playerClose}
                onPress={onClose}
                hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
            >
                <Ionicons name="close" size={32} color="#fff" />
            </TouchableOpacity>

            {isBuffering && (
                <View style={styles.bufferingOverlay} pointerEvents="none">
                    <ActivityIndicator size="large" color="#fff" />
                    <Text style={styles.bufferingText}>Buffering...</Text>
                </View>
            )}

            <VideoView
                player={player}
                style={styles.player}
                contentFit="contain"
                nativeControls
                onError={(e) => {
                    console.error("[VideoCard] VideoView error:", e);
                    Alert.alert("Playback Error", "Could not play this video.");
                    onClose();
                }}
            />
        </View>
    );
};

export default memo(VideoMessageCard);
