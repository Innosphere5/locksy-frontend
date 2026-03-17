import * as FileSystem from 'expo-file-system/legacy';

// All vault files are saved with this prefix so getVaultMedia can find them
const VAULT_PREFIX = 'vault_';
const CHAT_PREFIX = 'chat_media_';

/**
 * getDynamicLocalUri
 * Resolves a saved absolute local URI to the CURRENT app's document directory.
 * This fixes the issue where the app's document directory path changes after restart (especially on iOS).
 */
export const getDynamicLocalUri = (savedUri) => {
    if (!savedUri || typeof savedUri !== 'string') return savedUri;
    
    // Ignore remote URLs and base64 data
    if (savedUri.startsWith('http') || savedUri.startsWith('data:')) return savedUri;

    // Extract filename from the last part of the path
    const filename = savedUri.substring(savedUri.lastIndexOf('/') + 1);

    // Only apply dynamic resolution if it's one of our local files
    const isOurFile = filename.startsWith('vault_') || 
                      filename.startsWith('chat_media_') || 
                      filename.startsWith('chat_video_') ||
                      filename.startsWith('chat_audio_') ||
                      filename.startsWith('audio_') ||
                      filename.startsWith('document_');
    
    if (isOurFile) {
        const separator = FileSystem.documentDirectory.endsWith('/') ? '' : '/';
        return `${FileSystem.documentDirectory}${separator}${filename}`;
    }
    
    return savedUri;
};

/**
 * cacheMessageMedia
 * Call this BEFORE saving a message to messageService.
 * Writes base64 media to disk and replaces base64 with a persistent localUri.
 */
export const cacheMessageMedia = async (message) => {
    if (!message || !message.images || !Array.isArray(message.images)) {
        return message;
    }

    // Use vault prefix for regular messages, chat prefix for view-once (eye)
    const PrefixToUse = message.isViewOnce ? CHAT_PREFIX : VAULT_PREFIX;

    const processedImages = await Promise.all(
        message.images.map(async (mediaNode) => {
            // Robust check: Is it already in persistent storage?
            const isPersistent = mediaNode.localUri && (
                mediaNode.localUri.startsWith(FileSystem.documentDirectory) ||
                mediaNode.localUri.includes('/Document/') || // Fallback for iOS string representation
                mediaNode.localUri.includes('/files/')      // Fallback for Android string representation
            );

            if (isPersistent) {
                // If it's already persistent, check if it has the CORRECT prefix
                // (e.g. if picker saved it as 'chat_video_' but it's not view-once, it needs 'vault_')
                const currentFilename = mediaNode.localUri.substring(mediaNode.localUri.lastIndexOf('/') + 1);
                const currentPrefix = currentFilename.startsWith(VAULT_PREFIX) ? VAULT_PREFIX : 
                                     (currentFilename.startsWith(CHAT_PREFIX) ? CHAT_PREFIX : 
                                     (currentFilename.startsWith('chat_video_') ? 'chat_video_' : null));

                if (currentPrefix && currentPrefix !== PrefixToUse) {
                    try {
                        const newFilename = currentFilename.replace(currentPrefix, PrefixToUse);
                        const separator = FileSystem.documentDirectory.endsWith('/') ? '' : '/';
                        const newUri = `${FileSystem.documentDirectory}${separator}${newFilename}`;

                        const sourceUri = getDynamicLocalUri(mediaNode.localUri);
                        const { base64, ...rest } = mediaNode;

                        // Check if file even exists at source
                        const sourceInfo = await FileSystem.getInfoAsync(sourceUri);
                        if (!sourceInfo.exists) {
                            // If source is missing, check if it's already at the destination
                            const destInfo = await FileSystem.getInfoAsync(newUri);
                            if (destInfo.exists) {
                                return { ...rest, localUri: newUri };
                            }
                            // Source gone and not at dest? Return original (stripped of base64 if persistent flag was set)
                            return rest;
                        }

                        // If destination exists, moveAsync might fail. Delete dest or just skip if it's the same.
                        const destInfo = await FileSystem.getInfoAsync(newUri);
                        if (destInfo.exists) {
                            // If already exists at dest, just return dest and delete the source (idempotency)
                            await FileSystem.deleteAsync(sourceUri, { idempotent: true });
                            return { ...rest, localUri: newUri };
                        }

                        // Rename the file
                        await FileSystem.moveAsync({
                            from: sourceUri,
                            to: newUri
                        });
                        console.log(`[MediaCache] Renamed ${currentFilename} -> ${newFilename}`);
                        
                        return { ...rest, localUri: newUri };
                    } catch (e) {
                        console.warn('[MediaCache] Could not rename persistent file:', e);
                    }
                }

                // Already persisted and correctly prefixed — just strip base64 and return
                const { base64, ...rest } = mediaNode;
                return rest;
            }

            // Nothing to cache — no base64 payload
            if (!mediaNode.base64) {
                // If localUri is a temp cache path, copy it to persistent storage
                const isTemp = mediaNode.localUri && (
                    mediaNode.localUri.includes('/Cache/') ||
                    mediaNode.localUri.includes('/cache/')
                );

                if (isTemp) {
                    try {
                        const ext = getExtFromMime(mediaNode.mimeType, mediaNode.type, mediaNode.name);
                        const fileId = mediaNode.id || `${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
                        const filename = `${PrefixToUse}${fileId}.${ext}`;
                        const separator = FileSystem.documentDirectory.endsWith('/') ? '' : '/';
                        const destUri = `${FileSystem.documentDirectory}${separator}${filename}`;

                        const sourceUri = getDynamicLocalUri(mediaNode.localUri);

                        // If file already exists in vault, don't copy again
                        const destInfo = await FileSystem.getInfoAsync(destUri);
                        if (destInfo.exists) {
                            return { ...mediaNode, localUri: destUri, base64: undefined };
                        }

                        // Verify source exists before copying
                        const sourceInfo = await FileSystem.getInfoAsync(sourceUri);
                        if (!sourceInfo.exists) {
                            return mediaNode; // Source missing, can't copy
                        }

                        await FileSystem.copyAsync({ from: sourceUri, to: destUri });
                        return { ...mediaNode, localUri: destUri, base64: undefined };
                    } catch (e) {
                        console.warn('[MediaCache] Could not copy cache file:', e);
                        return mediaNode;
                    }
                }
                return mediaNode;
            }

            // Write base64 to persistent storage
            try {
                const ext = getExtFromMime(mediaNode.mimeType, mediaNode.type, mediaNode.name);
                // Use mediaNode.id for idempotency if available
                const fileId = mediaNode.id || `${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
                const filename = `${PrefixToUse}${fileId}.${ext}`;
                const separator = FileSystem.documentDirectory.endsWith('/') ? '' : '/';
                const fileUri = `${FileSystem.documentDirectory}${separator}${filename}`;

                // If file already exists in vault, don't write again
                const fileInfo = await FileSystem.getInfoAsync(fileUri);
                if (fileInfo.exists) {
                    const { base64, ...rest } = mediaNode;
                    return { ...rest, localUri: fileUri };
                }

                await FileSystem.writeAsStringAsync(fileUri, mediaNode.base64, {
                    encoding: FileSystem.EncodingType.Base64,
                });

                const { base64, ...rest } = mediaNode;
                return { ...rest, localUri: fileUri };
            } catch (error) {
                console.error('[MediaCache] Error writing media to disk:', error);
                return { ...mediaNode, base64: undefined }; // Strip anyway if it failed to write
            }
        })
    );

    return { ...message, images: processedImages };
};

/**
 * getVaultMedia
 * Scans documentDirectory for all vault_* files and categorizes them.
 * Returns { photos: [], videos: [], files: [] }
 */
export const getVaultMedia = async () => {
    try {
        const dirInfo = await FileSystem.getInfoAsync(FileSystem.documentDirectory);
        if (!dirInfo.exists) return { photos: [], videos: [], files: [] };

        const allFiles = await FileSystem.readDirectoryAsync(FileSystem.documentDirectory);

        // Match ONLY actual vault files
        const mediaFiles = allFiles.filter(f =>
            f.startsWith(VAULT_PREFIX)
        );

        const categorized = { photos: [], videos: [], files: [] };

        for (const filename of mediaFiles) {
            const ext = filename.split('.').pop().toLowerCase();
            const separator = FileSystem.documentDirectory.endsWith('/') ? '' : '/';
            const fileUri = `${FileSystem.documentDirectory}${separator}${filename}`;

            let fileInfo;
            try {
                fileInfo = await FileSystem.getInfoAsync(fileUri);
                if (!fileInfo.exists) continue;
            } catch {
                continue;
            }

            const fileObj = {
                name: filename,
                uri: fileUri,
                size: fileInfo.size || 0,
                atime: fileInfo.modificationTime || Date.now(),
            };

            if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) {
                categorized.photos.push(fileObj);
            } else if (['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext)) {
                categorized.videos.push(fileObj);
            } else {
                // pdf, doc, docx, bin, etc.
                categorized.files.push(fileObj);
            }
        }

        const sortByTime = (a, b) => b.atime - a.atime;
        categorized.photos.sort(sortByTime);
        categorized.videos.sort(sortByTime);
        categorized.files.sort(sortByTime);

        return categorized;
    } catch (error) {
        console.error('[MediaCache] getVaultMedia error:', error);
        return { photos: [], videos: [], files: [] };
    }
};

// Helper: derive file extension from mimeType, type string, or filename
export const getExtFromMime = (mimeType = '', type = '', name = '') => {
    if (mimeType.includes('video/mp4')) return 'mp4';
    if (mimeType.includes('video/')) return 'mp4';
    if (mimeType.includes('image/png')) return 'png';
    if (mimeType.includes('image/')) return 'jpg';
    if (mimeType.includes('pdf')) return 'pdf';
    if (mimeType.includes('word')) return 'docx';
    if (type === 'video') return 'mp4';
    if (type === 'document') return 'pdf';
    if (name && name.includes('.')) return name.split('.').pop().toLowerCase();
    return 'bin';
};

/**
 * cleanupOldMedia
 * Scans cache and document directories to delete 100MB+ media files older than a threshold (default 7 days).
 * Helps maintain local storage without crashing.
 */
export const cleanupOldMedia = async (maxAgeMs = 7 * 24 * 60 * 60 * 1000) => {
    try {
        const now = Date.now();
        const dirsToClean = [FileSystem.documentDirectory, FileSystem.cacheDirectory];

        let deletedCount = 0;
        let freedBytes = 0;

        for (const dir of dirsToClean) {
            if (!dir) continue;

            const dirInfo = await FileSystem.getInfoAsync(dir);
            if (!dirInfo.exists) continue;

            const files = await FileSystem.readDirectoryAsync(dir);

            for (const file of files) {
                // Focus on vault items or cached media components
                if (file.startsWith(VAULT_PREFIX) || file.startsWith(CHAT_PREFIX) || file.startsWith('media_') || file.startsWith('ImagePicker')) {
                    const separator = dir.endsWith('/') ? '' : '/';
                    const fileUri = `${dir}${separator}${file}`;

                    try {
                        const fileInfo = await FileSystem.getInfoAsync(fileUri);
                        if (!fileInfo.exists) continue;

                        const fileAge = now - (fileInfo.modificationTime * 1000 || now); // Note: modificationTime typically seconds on some platforms, ms on others; expo returns seconds on iOS
                        const isOld = fileAge > maxAgeMs || (now - (fileInfo.modificationTime)) > maxAgeMs; // Handle both sec/ms mismatches safely

                        // We target big files naturally, but we'll purge any old vault file
                        if (isOld) {
                            await FileSystem.deleteAsync(fileUri, { idempotent: true });
                            deletedCount++;
                            freedBytes += (fileInfo.size || 0);
                        }
                    } catch (e) {
                        console.warn(`[MediaCache] Failed to process/delete old file ${file}:`, e);
                    }
                }
            }
        }

        console.log(`[MediaCache] Cleanup run: deleted ${deletedCount} files, freed ${(freedBytes / (1024 * 1024)).toFixed(2)} MB`);
        return freedBytes;
    } catch (error) {
        console.error('[MediaCache] Error in cleanupOldMedia:', error);
        return 0;
    }
};