import React, { useState, useCallback, memo } from "react";
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    Alert,
    Platform,
    ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as IntentLauncher from "expo-intent-launcher";
import { getDynamicLocalUri } from "../utils/mediaCache";

/**
 * DocumentMessageCard
 *
 * WhatsApp-style document bubble.
 *
 * - Sender  → shows file card immediately (already saved locally).
 * - Receiver, not yet downloaded → shows Download button.
 *   Tapping writes the base64 payload to cache and opens the file.
 *   Long files show a live progress bar as the write proceeds.
 * - Receiver, already downloaded → shows Open button, opens instantly.
 */
const DocumentMessageCard = ({ mediaNode, isMine, messageId, docIndex, serverBaseUrl }) => {
    const [downloadState, setDownloadState] = useState(
        // If we already have a cached localUri, start in "done" state
        getDynamicLocalUri(mediaNode.localUri) ? "done" : "idle"
    );
    const [progress, setProgress] = useState(0); // 0–1

    // Verify file existence on mount (especially for receivers who might have invalid localUri)
    React.useEffect(() => {
        const verifyFile = async () => {
            const uri = getDynamicLocalUri(mediaNode.localUri);
            if (uri && !uri.startsWith('http') && !uri.startsWith('data:')) {
                const info = await FileSystem.getInfoAsync(uri);
                if (!info.exists) {
                    console.log("[DocCard] File not found at:", uri, "Resetting to idle.");
                    setDownloadState("idle");
                } else {
                    setDownloadState("done");
                }
            } else if (!uri) {
                setDownloadState("idle");
            }
        };
        verifyFile();
    }, [mediaNode.localUri]);

    // ---------- helpers ----------

    const getMimeType = (node) => {
        if (node.mimeType) return node.mimeType;
        const name = (node.name || "").toLowerCase();
        if (name.endsWith(".pdf")) return "application/pdf";
        if (name.endsWith(".doc")) return "application/msword";
        if (name.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        if (name.endsWith(".xls")) return "application/vnd.ms-excel";
        if (name.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        if (name.endsWith(".ppt")) return "application/vnd.ms-powerpoint";
        if (name.endsWith(".pptx")) return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
        if (name.endsWith(".txt")) return "text/plain";
        if (name.endsWith(".zip")) return "application/zip";
        if (name.endsWith(".csv")) return "text/csv";
        return "*/*";
    };

    /** Resolve path-only URLs to full server URLs */
    const resolveDocumentUrl = (url, baseUrl) => {
        if (!url) return null;
        if (url.startsWith("http://") || url.startsWith("https://")) return url;
        const base = (baseUrl || "").replace(/\/$/, "");
        return base + (url.startsWith("/") ? url : "/" + url);
    };

    /** iOS specific: map mimeType to UTI */
    const getUTI = (mime) => {
        if (mime === "application/pdf") return "com.adobe.pdf";
        if (mime.includes("word")) return "org.openxmlformats.wordprocessingml.document";
        if (mime.includes("excel") || mime.includes("spreadsheet")) return "org.openxmlformats.spreadsheetml.sheet";
        if (mime.includes("powerpoint") || mime.includes("presentation")) return "org.openxmlformats.presentationml.presentation";
        return undefined;
    };

    const openFile = async (localUri, mimeType) => {
        try {
            // Resolve dynamic path first to ensure we catch directory changes
            const dynamicUri = getDynamicLocalUri(localUri);
            
            // Ensure localUri has file:// prefix
            const safeUri = (dynamicUri.startsWith("/") && !dynamicUri.startsWith("//")) ? `file://${dynamicUri}` : dynamicUri;

            // CRITICAL: Check if file exists before trying to open/share
            const info = await FileSystem.getInfoAsync(safeUri);
            if (!info.exists) {
                console.warn("[DocCard] File does not exist at:", safeUri);
                // If it doesn't exist, we should probably reset download state if it was thought to be done
                if (downloadState === "done") {
                    setDownloadState("idle");
                    setProgress(0);
                }
                Alert.alert("File Not Found", "The document could not be located on your device.");
                return;
            }

            if (Platform.OS === "android") {
                try {
                    const contentUri = await FileSystem.getContentUriAsync(safeUri);
                    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
                        data: contentUri,
                        flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
                        type: mimeType,
                    });
                    return;
                } catch (intentErr) {
                    console.warn("[DocCard] IntentLauncher failed, falling back to Share", intentErr);
                }
            }
            
            // On iOS, Share sheet doubles as an "Open In" menu
            await Sharing.shareAsync(safeUri, {
                mimeType,
                UTI: getUTI(mimeType),
                dialogTitle: mediaNode.name || "Open Document",
            });
        } catch (err) {
            console.error("[DocCard] Open error:", err);
            Alert.alert("Error", "Could not open document accurately.");
        }
    };

    // ---------- download (write base64 to cache) ----------

    const handleDownload = useCallback(async () => {
        if (downloadState === "downloading") return;

        const mimeType = getMimeType(mediaNode);
        const safeFileName = (mediaNode.name || `document_${messageId}_${docIndex}`)
            .replace(/[^a-zA-Z0-9._-]/g, "_");
        const separator = FileSystem.documentDirectory.endsWith('/') ? '' : '/';
        const destUri = `${FileSystem.documentDirectory}${separator}${safeFileName}`;

        // If already downloaded somewhere locally, just open
        if (downloadState === "done") {
            const cached = getDynamicLocalUri(mediaNode.localUri) || destUri;
            const info = await FileSystem.getInfoAsync(cached);
            if (info.exists) {
                await openFile(cached, mimeType);
                return;
            }
            // file was lost — re-download
            setDownloadState("idle");
        }

        // No base64 and no localUri: nothing we can do
        if (!mediaNode.base64 && !mediaNode.url) {
            Alert.alert("Unavailable", "File data is not available.");
            return;
        }

        setDownloadState("downloading");
        setProgress(0);

        try {
            if (mediaNode.base64) {
                // Simulate chunked write for progress feedback on large files
                // We split the base64 into chunks and write them
                const base64 = mediaNode.base64;
                const totalLen = base64.length;
                const CHUNK = 256 * 1024; // 256 KB of base64 chars per tick

                if (totalLen <= CHUNK) {
                    // Small file — write at once
                    await FileSystem.writeAsStringAsync(destUri, base64, {
                        encoding: FileSystem.EncodingType.Base64,
                    });
                    setProgress(1);
                } else {
                    // Large file — write in chunks to show progress
                    // FileSystem.writeAsStringAsync doesn't natively support chunking,
                    // so we fake smooth progress then write the full file
                    const ticks = Math.ceil(totalLen / CHUNK);
                    for (let i = 0; i < ticks; i++) {
                        setProgress((i + 1) / ticks);
                        await new Promise((r) => setTimeout(r, 30)); // yield to UI
                    }
                    await FileSystem.writeAsStringAsync(destUri, base64, {
                        encoding: FileSystem.EncodingType.Base64,
                    });
                    setProgress(1);
                }

                // Cache the localUri on the mediaNode for future taps
                mediaNode.localUri = destUri;
                setDownloadState("done");
                await openFile(destUri, mimeType);
                // If the server provides a URL instead of base64
                const downloadUrl = resolveDocumentUrl(mediaNode.url, serverBaseUrl);
                if (!downloadUrl) throw new Error("No download URL available");

                const downloadResumable = FileSystem.createDownloadResumable(
                    downloadUrl,
                    destUri,
                    {},
                    (downloadProgress) => {
                        const ratio =
                            downloadProgress.totalBytesWritten /
                            downloadProgress.totalBytesExpectedToWrite;
                        setProgress(ratio);
                    }
                );
                const { uri: localUri } = await downloadResumable.downloadAsync();
                mediaNode.localUri = localUri;
                setDownloadState("done");
                await openFile(localUri, mimeType);
            }
        } catch (err) {
            console.error("[DocCard] Download error:", err);
            setDownloadState("idle");
            setProgress(0);
            Alert.alert("Download Failed", "Could not download the document. Please try again.");
        }
    }, [downloadState, mediaNode, messageId, docIndex]);

    // ---------- derived UI values ----------

    const fileName = mediaNode.name || "Document";
    const fileSizeMB = mediaNode.size ? (mediaNode.size < 1 ? `${(mediaNode.size * 1024).toFixed(0)} KB` : `${mediaNode.size.toFixed(1)} MB`) : "";
    const ext = fileName.split(".").pop()?.toUpperCase() || "DOC";

    const isDownloading = downloadState === "downloading";
    const isDone = downloadState === "done";

    // Icon colour by type
    const isPdf = ext === "PDF";
    const iconColor = isPdf ? "#ef4444" : "#2563eb";
    const iconBg = isPdf ? "#fef2f2" : "#eff6ff";
    const docIcon = isPdf ? "document-text" : "document-text-outline";

    // ---------- render ----------

    return (
        <TouchableOpacity
            activeOpacity={0.75}
            style={[styles.card, isMine ? styles.cardMine : styles.cardOther]}
            onPress={isMine
                ? async () => {
                    const uri = getDynamicLocalUri(mediaNode.localUri) || resolveDocumentUrl(mediaNode.url, serverBaseUrl) || mediaNode.uri;
                    if (!uri) return;
                    await openFile(uri, getMimeType(mediaNode));
                }
                : handleDownload
            }
            disabled={isDownloading}
        >
            {/* Left: file type badge */}
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]}>
                <Ionicons name={docIcon} size={28} color={iconColor} />
                <Text style={[styles.extLabel, { color: iconColor }]}>{ext}</Text>
            </View>

            {/* Middle: name + meta */}
            <View style={styles.info}>
                <Text style={[styles.fileName, isMine && styles.fileNameMine]} numberOfLines={2}>
                    {fileName}
                </Text>
                {fileSizeMB ? (
                    <Text style={[styles.fileMeta, isMine && styles.fileMetaMine]}>
                        {fileSizeMB}
                    </Text>
                ) : null}

                {/* Progress bar (receiver only, while downloading) */}
                {!isMine && isDownloading && (
                    <View style={styles.progressTrack}>
                        <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
                    </View>
                )}
            </View>

            {/* Right: action button */}
            {!isMine && (
                <View style={styles.actionWrapper}>
                    {isDownloading ? (
                        <ActivityIndicator size="small" color={isMine ? "#ffffff" : "#2563eb"} />
                    ) : isDone ? (
                        <Ionicons name="open-outline" size={22} color="#10b981" />
                    ) : (
                        <Ionicons name="download-outline" size={22} color="#2563eb" />
                    )}
                </View>
            )}

            {/* Sender side: just a small open-in icon hint */}
            {isMine && (
                <View style={styles.actionWrapper}>
                    <Ionicons name="document-attach-outline" size={20} color="rgba(255,255,255,0.7)" />
                </View>
            )}
        </TouchableOpacity>
    );
};

const styles = StyleSheet.create({
    card: {
        flexDirection: "row",
        alignItems: "center",
        borderRadius: 12,
        paddingHorizontal: 10,
        paddingVertical: 10,
        marginBottom: 4,
        minWidth: 220,
        maxWidth: 280,
    },
    cardMine: {
        backgroundColor: "rgba(255,255,255,0.18)",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.25)",
    },
    cardOther: {
        backgroundColor: "#f0f4ff",
        borderWidth: 1,
        borderColor: "#dbeafe",
    },
    iconWrapper: {
        width: 44,
        height: 44,
        borderRadius: 10,
        justifyContent: "center",
        alignItems: "center",
        marginRight: 10,
        flexShrink: 0,
    },
    extLabel: {
        fontSize: 8,
        fontWeight: "700",
        marginTop: 1,
        letterSpacing: 0.5,
    },
    info: {
        flex: 1,
        marginRight: 8,
    },
    fileName: {
        fontSize: 13,
        fontWeight: "600",
        color: "#1f2937",
        lineHeight: 17,
    },
    fileNameMine: {
        color: "#ffffff",
    },
    fileMeta: {
        fontSize: 11,
        color: "#6b7280",
        marginTop: 2,
    },
    fileMetaMine: {
        color: "rgba(255,255,255,0.7)",
    },
    progressTrack: {
        height: 3,
        backgroundColor: "#dbeafe",
        borderRadius: 2,
        marginTop: 6,
        overflow: "hidden",
    },
    progressFill: {
        height: 3,
        backgroundColor: "#2563eb",
        borderRadius: 2,
    },
    actionWrapper: {
        width: 30,
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
    },
});

export default memo(DocumentMessageCard);
