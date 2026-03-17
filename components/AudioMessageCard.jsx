/**
 * AudioMessageCard.jsx
 *
 * WhatsApp-style voice message bubble with playback controls.
 */

import React, { useState, useRef, useCallback, useEffect, memo } from "react";
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    Alert,
    ActivityIndicator,
    Animated,
    Dimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import { getDynamicLocalUri } from "../utils/mediaCache";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

const formatDuration = (millis) => {
    if (!millis || isNaN(millis)) return "0:00";
    const totalSeconds = millis / 1000;
    const m = Math.floor(totalSeconds / 60);
    const s = Math.floor(totalSeconds % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
};

const safeName = (mediaNode, messageId, docIndex) => {
    const base = (mediaNode.name || `audio_${messageId}_${docIndex}`)
        .replace(/[^a-zA-Z0-9._-]/g, "_");
    if (!/\.(m4a|aac|mp3|wav|ogg)$/i.test(base.toLowerCase())) return `${base}.m4a`;
    return base;
};

const ensureFileUri = (uri) => {
    if (!uri || typeof uri !== "string") return uri;
    if (uri.startsWith("file://") || uri.startsWith("http") || uri.startsWith("data:")) {
        return uri;
    }
    if (uri.startsWith("/")) return `file://${uri}`;
    return uri;
};

const resolveAudioUrl = (url, serverBaseUrl) => {
    if (!url) return null;
    if (url.startsWith("http://") || url.startsWith("https://")) return url;
    const base = (serverBaseUrl || "").replace(/\/$/, "");
    return base + (url.startsWith("/") ? url : "/" + url);
};

const AudioMessageCard = ({
    mediaNode,       // { uri, localUri, base64, name, mimeType, size, duration, url }
    isMine,
    messageId,
    docIndex,
    uploadProgress,
    serverBaseUrl,
    onDelete,
}) => {
    const existingUri = getDynamicLocalUri(mediaNode.localUri) || (isMine ? mediaNode.uri : null);

    const [dlState, setDlState] = useState(existingUri ? "done" : "idle");
    const [progress, setProgress] = useState(0); 
    const [isPlaying, setIsPlaying] = useState(false);
    const [playbackStatus, setPlaybackStatus] = useState(null);
    const [sound, setSound] = useState(null);
    const [isLoadingSound, setIsLoadingSound] = useState(false);

    const progressAnim = useRef(new Animated.Value(0)).current;
    const downloadResumable = useRef(null);

    // Sync anim value with playback progress
    useEffect(() => {
        if (playbackStatus && playbackStatus.isLoaded && playbackStatus.durationMillis > 0) {
            const p = playbackStatus.positionMillis / playbackStatus.durationMillis;
            Animated.timing(progressAnim, {
                toValue: p,
                duration: 100,
                useNativeDriver: false,
            }).start();
        }
    }, [playbackStatus]);

    // Verify file existence on mount (especially for receivers who might have invalid localUri)
    useEffect(() => {
        const verifyFile = async () => {
            const uri = getDynamicLocalUri(mediaNode.localUri) || (isMine ? mediaNode.uri : null);
            if (uri && !uri.startsWith('http') && !uri.startsWith('data:')) {
                const info = await FileSystem.getInfoAsync(ensureFileUri(uri));
                if (!info.exists) {
                    console.log("[AudioCard] File not found at:", uri, "Resetting to idle.");
                    setDlState("idle");
                } else {
                    setDlState("done");
                }
            } else if (!uri) {
                setDlState("idle");
            }
        };
        verifyFile();
    }, [mediaNode.localUri]);

    // Cleanup sound on unmount
    useEffect(() => {
        return () => {
            if (sound) {
                sound.unloadAsync();
            }
            if (downloadResumable.current) {
                downloadResumable.current.pauseAsync?.().catch(() => { });
            }
        };
    }, [sound]);

    const onPlaybackStatusUpdate = (status) => {
        if (status.isLoaded) {
            setPlaybackStatus(status);
            setIsPlaying(status.isPlaying);
            if (status.didJustFinish) {
                setIsPlaying(false);
                sound?.setPositionAsync(0);
            }
        } else {
            if (status.error) {
                console.error(`[AudioCard] Playback error: ${status.error}`);
            }
        }
    };

    const loadAndPlay = async (uri) => {
        try {
            setIsLoadingSound(true);
            const safeUri = ensureFileUri(uri);
            const { sound: newSound } = await Audio.Sound.createAsync(
                { uri: safeUri },
                { shouldPlay: true },
                onPlaybackStatusUpdate
            );
            setSound(newSound);
            setIsLoadingSound(false);
        } catch (err) {
            console.error("[AudioCard] Error loading sound:", err);
            setIsLoadingSound(false);
            Alert.alert("Playback Error", "Could not play this audio.");
        }
    };

    const handlePlayPause = async () => {
        if (sound) {
            if (isPlaying) {
                await sound.pauseAsync();
            } else {
                if (playbackStatus?.didJustFinish) {
                    await sound.setPositionAsync(0);
                }
                await sound.playAsync();
            }
        } else {
            const uri = getDynamicLocalUri(mediaNode.localUri) || (isMine ? mediaNode.uri : null);
            if (uri) {
                await loadAndPlay(uri);
            } else {
                await handleDownload();
            }
        }
    };

    const handleDownload = async () => {
        if (dlState === "downloading") return;

        const separator = FileSystem.cacheDirectory.endsWith('/') ? '' : '/';
        const destUri = `${FileSystem.cacheDirectory}${separator}${safeName(mediaNode, messageId, docIndex)}`;

        setDlState("downloading");
        setProgress(0);

        const downloadUrl = resolveAudioUrl(mediaNode.url, serverBaseUrl);

        try {
            if (mediaNode.base64) {
                await FileSystem.writeAsStringAsync(destUri, mediaNode.base64, {
                    encoding: FileSystem.EncodingType.Base64,
                });
                mediaNode.localUri = destUri;
                setDlState("done");
                await loadAndPlay(destUri);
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
                    mediaNode.localUri = result.uri;
                    setDlState("done");
                    await loadAndPlay(result.uri);
                }
            }
        } catch (err) {
            console.error("[AudioCard] Download error:", err);
            setDlState("idle");
            Alert.alert("Download Failed", "Could not download the voice message.");
        }
    };

    const isDownloading = dlState === "downloading";
    const durationDisplay = playbackStatus?.isLoaded 
        ? formatDuration(playbackStatus.durationMillis) 
        : (mediaNode.duration ? formatDuration(mediaNode.duration * 1000) : "0:00");
    
    const currentPositionDisplay = playbackStatus?.isLoaded 
        ? formatDuration(playbackStatus.positionMillis) 
        : "0:00";

    return (
        <View style={styles.container}>
            <TouchableOpacity 
                onPress={handlePlayPause}
                style={styles.playButton}
                activeOpacity={0.7}
            >
                {isLoadingSound ? (
                    <ActivityIndicator size="small" color={isMine ? "#fff" : "#2563eb"} />
                ) : isDownloading ? (
                    <ActivityIndicator size="small" color={isMine ? "#fff" : "#2563eb"} />
                ) : (
                    <Ionicons 
                        name={isPlaying ? "pause" : "play"} 
                        size={24} 
                        color={isMine ? "#fff" : "#2563eb"} 
                    />
                )}
            </TouchableOpacity>

            <View style={styles.trackContainer}>
                <View style={styles.waveformContainer}>
                    {/* Simplified Waveform/Progress bar */}
                    <View style={styles.trackBackground} />
                    <Animated.View 
                        style={[
                            styles.trackFill,
                            { 
                                width: progressAnim.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: ["0%", "100%"],
                                }),
                                backgroundColor: isMine ? "rgba(255,255,255,0.7)" : "#2563eb"
                            }
                        ]} 
                    />
                </View>
                <View style={styles.footer}>
                    <Text style={[styles.timeText, isMine && styles.mineText]}>
                        {isPlaying ? currentPositionDisplay : durationDisplay}
                    </Text>
                    {isDownloading && (
                        <Text style={[styles.statusText, isMine && styles.mineText]}>
                            Downloading... {Math.round(progress * 100)}%
                        </Text>
                    )}
                </View>
            </View>

            {/* Microphone icon for branding */}
            <View style={styles.micIcon}>
                <Ionicons name="mic" size={16} color={isMine ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.3)"} />
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 8,
        paddingHorizontal: 10,
        width: 240,
        height: 60,
    },
    playButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: "rgba(0,0,0,0.05)",
    },
    trackContainer: {
        flex: 1,
        marginLeft: 12,
        justifyContent: "center",
    },
    waveformContainer: {
        height: 4,
        width: "100%",
        backgroundColor: "rgba(0,0,0,0.1)",
        borderRadius: 2,
        overflow: "hidden",
        marginBottom: 4,
    },
    trackBackground: {
        ...StyleSheet.absoluteFillObject,
    },
    trackFill: {
        height: "100%",
        borderRadius: 2,
    },
    footer: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
    },
    timeText: {
        fontSize: 11,
        color: "#666",
    },
    mineText: {
        color: "rgba(255,255,255,0.8)",
    },
    statusText: {
        fontSize: 10,
        color: "#2563eb",
    },
    micIcon: {
        marginLeft: 4,
        alignSelf: "flex-end",
        marginBottom: -4,
    }
});

export default memo(AudioMessageCard);
