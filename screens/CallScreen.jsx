import React, { useState, useEffect } from "react";
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    StatusBar,
    SafeAreaView,
    Platform,
    Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import connectionManager from "../utils/connectionManager";

const CallScreen = ({ navigation, route }) => {
    const { contact, isIncoming, callId, isVideo } = route.params || {};
    const [callStatus, setCallStatus] = useState(isIncoming ? "ringing" : "calling");
    const [isMuted, setIsMuted] = useState(false);
    const [isSpeaker, setIsSpeaker] = useState(false);
    const [cameraEnabled, setCameraEnabled] = useState(isVideo || false);
    const [duration, setDuration] = useState(0);

    // Timer for active call
    useEffect(() => {
        let timer;
        if (callStatus === "active") {
            timer = setInterval(() => {
                setDuration((prev) => prev + 1);
            }, 1000);
        }
        return () => clearInterval(timer);
    }, [callStatus]);

    // Handle incoming signaling events
    useEffect(() => {
        const handleCallEvent = (data) => {
            if (data.callId !== callId) return;

            if (data.type === "accept") {
                setCallStatus("active");
            } else if (data.type === "reject" || data.type === "end") {
                setCallStatus("ended");
                setTimeout(() => navigation.goBack(), 1500);
            }
        };

        const unsubscribe = connectionManager.on("call_signaling", handleCallEvent);

        // Auto-end if not answered in 30 seconds
        const timeout = setTimeout(() => {
            if (callStatus === "calling" || callStatus === "ringing") {
                handleEndCall();
            }
        }, 30000);

        return () => {
            unsubscribe();
            clearTimeout(timeout);
        };
    }, [callId, callStatus, navigation]);

    const emitSignaling = async (type) => {
        try {
            if (connectionManager.isConnected()) {
                await connectionManager.sendMessage(contact.phoneNumber, "[CALL_SIGNAL]", [
                    { type: "call_signal", signalType: type, callId, isVideo }
                ]);
                // Note: For a real app, you'd add dedicated signaling methods to the socket. 
                // We multiplex over sendMessage here for the P2P mock since it's E2E encrypted.
            } else {
                Alert.alert("Offline", "Cannot connect to signaling server.");
            }
        } catch (e) {
            console.warn("Signaling failed:", e);
        }
    };

    const handleAcceptCall = () => {
        setCallStatus("active");
        emitSignaling("accept");
    };

    const handleEndCall = () => {
        setCallStatus("ended");
        emitSignaling("end");
        setTimeout(() => navigation.goBack(), 1000);
    };

    const formatDuration = (secs) => {
        const m = Math.floor(secs / 60);
        const s = secs % 60;
        return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
    };

    return (
        <SafeAreaView style={styles.container}>
            <StatusBar barStyle="light-content" backgroundColor="#111827" />

            {/* Top Bar */}
            <View style={styles.topBar}>
                <View style={styles.e2eeBadge}>
                    <Ionicons name="lock-closed" size={12} color="#10b981" />
                    <Text style={styles.e2eeText}>End-to-End Encrypted</Text>
                </View>
            </View>

            {/* Main Content */}
            <View style={styles.mainContent}>
                <View style={styles.avatarContainer}>
                    <Text style={styles.avatarEmoji}>{contact?.avatar || "👤"}</Text>
                </View>
                <Text style={styles.contactName}>{contact?.name || contact?.phoneNumber || "Unknown Contact"}</Text>
                <Text style={styles.statusText}>
                    {callStatus === "calling" && "Calling..."}
                    {callStatus === "ringing" && "Incoming Call"}
                    {callStatus === "active" && formatDuration(duration)}
                    {callStatus === "ended" && "Call Ended"}
                </Text>
            </View>

            {/* Control Buttons */}
            <View style={styles.controlsContainer}>
                {callStatus === "ringing" ? (
                    <View style={styles.incomingControls}>
                        <TouchableOpacity style={[styles.controlButton, styles.rejectButton]} onPress={handleEndCall}>
                            <Ionicons name="call" size={32} color="#ffffff" style={{ transform: [{ rotate: "135deg" }] }} />
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.controlButton, styles.acceptButton]} onPress={handleAcceptCall}>
                            <Ionicons name="call" size={32} color="#ffffff" />
                        </TouchableOpacity>
                    </View>
                ) : (
                    <View style={styles.activeControls}>
                        <TouchableOpacity
                            style={[styles.smallControl, isMuted && styles.controlActive]}
                            onPress={() => setIsMuted(!isMuted)}
                        >
                            <Ionicons name={isMuted ? "mic-off" : "mic"} size={28} color="#ffffff" />
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[styles.smallControl, cameraEnabled && styles.controlActive]}
                            onPress={() => setCameraEnabled(!cameraEnabled)}
                        >
                            <Ionicons name={cameraEnabled ? "videocam" : "videocam-off"} size={28} color="#ffffff" />
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[styles.smallControl, isSpeaker && styles.controlActive]}
                            onPress={() => setIsSpeaker(!isSpeaker)}
                        >
                            <Ionicons name={isSpeaker ? "volume-high" : "volume-medium"} size={28} color="#ffffff" />
                        </TouchableOpacity>

                        <TouchableOpacity style={[styles.controlButton, styles.rejectButton, { marginLeft: 20 }]} onPress={handleEndCall}>
                            <Ionicons name="call" size={32} color="#ffffff" style={{ transform: [{ rotate: "135deg" }] }} />
                        </TouchableOpacity>
                    </View>
                )}
            </View>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: "#111827",
    },
    topBar: {
        flexDirection: "row",
        justifyContent: "center",
        paddingVertical: 20,
        marginTop: Platform.OS === "android" ? StatusBar.currentHeight : 0,
    },
    e2eeBadge: {
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: "rgba(16, 185, 129, 0.15)",
        paddingHorizontal: 16,
        paddingVertical: 6,
        borderRadius: 20,
        gap: 6,
    },
    e2eeText: {
        color: "#10b981",
        fontSize: 12,
        fontWeight: "700",
    },
    mainContent: {
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        paddingBottom: 60,
    },
    avatarContainer: {
        width: 140,
        height: 140,
        borderRadius: 70,
        backgroundColor: "rgba(255,255,255,0.1)",
        justifyContent: "center",
        alignItems: "center",
        marginBottom: 30,
        borderWidth: 2,
        borderColor: "rgba(255,255,255,0.2)",
    },
    avatarEmoji: {
        fontSize: 64,
    },
    contactName: {
        fontSize: 28,
        fontWeight: "800",
        color: "#ffffff",
        marginBottom: 8,
    },
    statusText: {
        fontSize: 18,
        color: "#9ca3af",
        fontWeight: "500",
    },
    controlsContainer: {
        paddingBottom: Platform.OS === "ios" ? 40 : 30,
        paddingHorizontal: 30,
    },
    incomingControls: {
        flexDirection: "row",
        justifyContent: "space-around",
        alignItems: "center",
    },
    activeControls: {
        flexDirection: "row",
        justifyContent: "center",
        alignItems: "center",
        gap: 20,
    },
    controlButton: {
        width: 72,
        height: 72,
        borderRadius: 36,
        justifyContent: "center",
        alignItems: "center",
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 5,
    },
    smallControl: {
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: "rgba(255,255,255,0.15)",
        justifyContent: "center",
        alignItems: "center",
    },
    controlActive: {
        backgroundColor: "rgba(255,255,255,0.3)",
    },
    acceptButton: {
        backgroundColor: "#10b981",
    },
    rejectButton: {
        backgroundColor: "#ef4444",
    },
});

export default CallScreen;
