import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Modal,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { verifyTripOtp } from '../services/tripMasterService';

const OTP_LENGTH = 6;

export default function VerifyTripOtpModal({
    visible,
    onClose,
    onVerified,
    tripId,
    accountId,
    actionLabel,
    isDark,
    accentColor,
}) {
    const [digits, setDigits] = useState(Array(OTP_LENGTH).fill(''));
    const [loading, setLoading] = useState(false);
    const inputRefs = useRef([]);

    useEffect(() => {
        if (visible) {
            setDigits(Array(OTP_LENGTH).fill(''));
            setLoading(false);
        }
    }, [visible]);

    const changeDigit = (index, value) => {
        const entered = value.replace(/\D/g, '');
        const next = [...digits];
        if (entered.length > 1) {
            const pasted = entered.slice(0, OTP_LENGTH - index);
            pasted.split('').forEach((digit, offset) => {
                next[index + offset] = digit;
            });
            setDigits(next);
            inputRefs.current[Math.min(index + pasted.length, OTP_LENGTH - 1)]?.focus();
            return;
        }
        next[index] = entered;
        setDigits(next);
        if (entered && index < OTP_LENGTH - 1) inputRefs.current[index + 1]?.focus();
    };

    const verify = async () => {
        const otp = digits.join('');
        if (otp.length !== OTP_LENGTH) {
            Alert.alert('OTP Required', 'Please enter the complete 6-digit OTP.');
            return;
        }

        setLoading(true);
        try {
            const res = await verifyTripOtp({ tripId, accountId, otp });
            if (res?.success !== false) {
                Alert.alert('Success', res?.message || 'OTP verified');
                onClose();
                onVerified();
            } else {
                Alert.alert('Error', res?.message || 'Invalid OTP. Please try again.');
                setDigits(Array(OTP_LENGTH).fill(''));
                inputRefs.current[0]?.focus();
            }
        } catch {
            Alert.alert('Error', 'OTP verification failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <View style={styles.overlay}>
                <View style={[styles.card, isDark && styles.cardDark]}>
                    <Text style={[styles.title, isDark && styles.textWhite]}>Verify OTP</Text>
                    <Text style={styles.subtitle}>Required to {actionLabel.toLowerCase()} device</Text>
                    <Text style={[styles.instruction, isDark && styles.textGray]}>
                        Enter the 6-digit OTP sent to the authorised contact.
                    </Text>

                    <View style={styles.digitsRow}>
                        {digits.map((digit, index) => (
                            <TextInput
                                key={index}
                                ref={(ref) => { inputRefs.current[index] = ref; }}
                                value={digit}
                                onChangeText={(value) => changeDigit(index, value)}
                                onKeyPress={({ nativeEvent }) => {
                                    if (nativeEvent.key === 'Backspace' && !digits[index] && index > 0) {
                                        inputRefs.current[index - 1]?.focus();
                                    }
                                }}
                                keyboardType="number-pad"
                                maxLength={OTP_LENGTH}
                                editable={!loading}
                                selectTextOnFocus
                                style={[styles.digitInput, isDark && styles.digitInputDark, digit ? { borderColor: accentColor } : null]}
                                accessibilityLabel={`OTP digit ${index + 1}`}
                            />
                        ))}
                    </View>

                    <View style={styles.buttonRow}>
                        <TouchableOpacity
                            style={styles.cancelButton}
                            onPress={onClose}
                            disabled={loading}
                        >
                            <Text style={styles.cancelButtonText}>Cancel</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.verifyButton, { backgroundColor: accentColor }, (loading || digits.join('').length !== OTP_LENGTH) && styles.disabledButton]}
                            onPress={verify}
                            disabled={loading || digits.join('').length !== OTP_LENGTH}
                        >
                            {loading
                                ? <ActivityIndicator color="#fff" />
                                : <Text style={styles.verifyButtonText}>Verify &amp; {actionLabel}</Text>}
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 20 },
    card: { backgroundColor: '#fff', borderRadius: 16, padding: 20 },
    cardDark: { backgroundColor: '#111827' },
    title: { color: '#111827', fontSize: 17, fontWeight: '800' },
    subtitle: { color: '#6B7280', fontSize: 12, marginTop: 4 },
    instruction: { color: '#6B7280', fontSize: 13, textAlign: 'center', marginTop: 22, marginBottom: 16 },
    textWhite: { color: '#fff' },
    textGray: { color: '#9CA3AF' },
    digitsRow: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
    digitInput: { width: 40, height: 48, borderWidth: 2, borderColor: '#D1D5DB', borderRadius: 10, backgroundColor: '#F9FAFB', color: '#111827', textAlign: 'center', fontSize: 18, fontWeight: '700' },
    digitInputDark: { borderColor: '#4B5563', backgroundColor: '#1F2937', color: '#fff' },
    buttonRow: { flexDirection: 'row', gap: 10, marginTop: 24 },
    cancelButton: { flex: 1, borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
    cancelButtonText: { color: '#6B7280', fontSize: 13, fontWeight: '700' },
    verifyButton: { flex: 1, borderRadius: 10, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
    verifyButtonText: { color: '#fff', fontSize: 12, fontWeight: '700' },
    disabledButton: { opacity: 0.5 },
});
