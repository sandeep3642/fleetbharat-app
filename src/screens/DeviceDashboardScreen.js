import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Modal,
    Pressable,
    RefreshControl,
    SafeAreaView,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import AccountDropdown from '../components/AccountDropdown';
import { Colors } from '../constants/colors';
import { getDeviceDashboardBatch } from '../services/deviceDashboardService';
import { getAccountHierarchy, getStoredAccountId } from '../services/tripMasterService';

const POLL_INTERVAL = 15000;

const pick = (record, ...keys) => {
    for (const key of keys) {
        if (record?.[key] !== undefined && record?.[key] !== null) return record[key];
    }
    return undefined;
};

const toBool = (value) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value === 1;
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        return ['1', 'true', 'on', 'locked'].includes(normalized);
    }
    return false;
};

const toNumber = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
};

const toNumberOrNull = (value) => {
    if (value === undefined || value === null || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};

const mapDevice = (record) => {
    const lockValue = pick(record, 'deviceLock', 'DeviceLock');
    const lockState = typeof lockValue === 'string' && lockValue.trim()
        ? lockValue.trim()
        : toBool(lockValue) ? 'Locked' : 'Unlocked';

    return {
        id: String(pick(record, 'id', 'Id', 'deviceNo', 'DeviceNo') ?? ''),
        deviceNo: String(pick(record, 'deviceNo', 'DeviceNo') ?? '-'),
        imei: String(pick(record, 'imei', 'Imei', 'IMEI') ?? ''),
        orgName: String(pick(record, 'orgName', 'OrgName') ?? ''),
        latitude: toNumberOrNull(pick(record, 'latitude', 'Latitude', 'lat')),
        longitude: toNumberOrNull(pick(record, 'longitude', 'Longitude', 'lng', 'lon')),
        speed: toNumber(pick(record, 'speed', 'Speed')),
        altitude: toNumber(pick(record, 'altitude', 'Altitude')),
        direction: toNumber(pick(record, 'direction', 'Direction')),
        ignition: toBool(pick(record, 'ignition', 'Ignition')),
        lockState,
        isLocked: /lock/i.test(lockState) && !/unlock/i.test(lockState),
        motorLock: toBool(pick(record, 'motorLock', 'MotorLock')),
        steelWireLock: toBool(pick(record, 'steelWireLock', 'SteelWireLock')),
        lockTampering: toBool(pick(record, 'lockTampering', 'LockTampering')),
        caseTampering: toBool(pick(record, 'caseTampering', 'CaseTampering')),
        steelWireCut: toBool(pick(record, 'steelWireCut', 'SteelWireCut')),
        vibration: toBool(pick(record, 'vibration', 'Vibration')),
        powerCut: toBool(pick(record, 'powerCut', 'PowerCut')),
        lowVoltage: toBool(pick(record, 'lowVoltage', 'LowVoltage')),
        powerUnderVoltage: toBool(pick(record, 'powerUnderVoltage', 'PowerUnderVoltage')),
        powerDown: toBool(pick(record, 'powerDown', 'PowerDown')),
        powerMode: toBool(pick(record, 'powerMode', 'PowerMode')),
        batteryLevel: toNumberOrNull(pick(record, 'device_battery_level', 'deviceBatteryLevel', 'batteryLevel')),
        gpsFixed: toBool(pick(record, 'gpsFixed', 'GpsFixed')),
        usedSatellite: toNumberOrNull(pick(record, 'usedSatellite', 'UsedSatellite')),
        gnssFault: toBool(pick(record, 'gnssFault', 'GnssFault')),
        gnssAntennaDisconnect: toBool(pick(record, 'gnssAntennaDisconnect', 'GnssAntennaDisconnect')),
        gnssAntennaShort: toBool(pick(record, 'gnssAntennaShort', 'GnssAntennaShort')),
        networkStrength: toNumberOrNull(pick(record, 'networkStrength', 'NetworkStrength')),
        cellId: String(pick(record, 'cellId', 'CellId') ?? ''),
        lac: String(pick(record, 'lac', 'Lac') ?? ''),
        mcc: String(pick(record, 'mcc', 'Mcc') ?? ''),
        mnc: String(pick(record, 'mnc', 'Mnc') ?? ''),
        lbs: toBool(pick(record, 'lbs', 'Lbs')),
        sos: toBool(pick(record, 'sos', 'Sos')),
        overSpeed: toBool(pick(record, 'overSpeed', 'OverSpeed')),
        collision: toBool(pick(record, 'collision', 'Collision')),
        fatigue: toBool(pick(record, 'fatigue', 'Fatigue')),
        danger: toBool(pick(record, 'danger', 'Danger')),
        rollover: toBool(pick(record, 'rollover', 'Rollover')),
        hardwareVersion: String(pick(record, 'hardwareVersion', 'HardwareVersion') ?? ''),
        historicData: toBool(pick(record, 'historicData', 'HistoricData')),
        gpsDate: String(pick(record, 'gpsDate', 'GpsDate') ?? ''),
        receivedAt: String(pick(record, 'receivedAt', 'ReceivedAt') ?? ''),
    };
};

const hasAlert = (device) => (
    device.lockTampering ||
    device.caseTampering ||
    device.steelWireCut ||
    device.sos ||
    device.collision ||
    device.powerCut ||
    device.lowVoltage ||
    device.danger ||
    device.rollover ||
    device.overSpeed
);

const formatDateTime = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? String(value)
        : date.toLocaleString('en-IN', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
        });
};

const getErrorMessage = (error) => {
    if (!error?.response) {
        return error?.code || error?.message === 'Network Error'
            ? 'Live service unreachable — showing last known data.'
            : error?.message || 'Unable to load live device data.';
    }
    return error.response.data?.message || `Failed to refresh (${error.response.status}).`;
};

function MetricCard({ icon, label, value, color }) {
    return (
        <View style={[styles.metricCard, { borderLeftColor: color }]}>
            <View style={[styles.metricIconWrap, { backgroundColor: `${color}18` }]}>
                <Text style={styles.metricIcon}>{icon}</Text>
            </View>
            <Text style={[styles.metricValue, { color }]}>{value}</Text>
            <Text style={styles.metricLabel}>{label}</Text>
        </View>
    );
}

function DeviceCard({ device, onPress }) {
    const batteryColor = device.batteryLevel === null
        ? Colors.gray
        : device.batteryLevel >= 60 ? Colors.success : device.batteryLevel >= 20 ? Colors.warning : Colors.danger;
    const alert = hasAlert(device);
    const lockColor = device.isLocked ? Colors.success : Colors.warning;

    return (
        <TouchableOpacity
            activeOpacity={0.8}
            onPress={onPress}
            style={[styles.deviceCard, alert && styles.deviceCardAlert]}
        >
            <View style={styles.deviceHeader}>
                <View style={styles.deviceTitleBlock}>
                    <Text style={styles.deviceTitle}>🔒  {device.deviceNo}</Text>
                    <Text style={styles.deviceSubtitle} numberOfLines={1}>
                        {device.orgName || 'Organization unavailable'}
                        {device.imei && device.imei !== '0' ? ` · IMEI ${device.imei}` : ''}
                    </Text>
                </View>
                <View style={[styles.pill, { backgroundColor: `${lockColor}20` }]}>
                    <Text style={[styles.pillText, { color: lockColor }]}>
                        {device.isLocked ? '🔒' : '🔓'} {device.lockState}
                    </Text>
                </View>
            </View>

            <View style={styles.vitalsGrid}>
                <Vital icon="🔋" label="Battery" value={device.batteryLevel === null ? '—' : `${device.batteryLevel}%`} color={batteryColor} />
                <Vital icon="📶" label="Signal" value={device.networkStrength === null ? '—' : `${device.networkStrength}/31`} />
                <Vital icon="🛰️" label="Satellites" value={device.usedSatellite === null ? '—' : String(device.usedSatellite)} color={device.gpsFixed ? Colors.success : Colors.gray} />
                <Vital icon="⚡" label="Ignition" value={device.ignition ? 'On' : 'Off'} color={device.ignition ? Colors.success : Colors.gray} />
            </View>

            <View style={styles.chipRow}>
                {device.lockTampering && <AlertChip label="Lock tamper" />}
                {device.caseTampering && <AlertChip label="Case tamper" />}
                {device.steelWireCut && <AlertChip label="Wire cut" />}
                {device.sos && <AlertChip label="SOS" />}
                {device.collision && <AlertChip label="Collision" />}
                {device.powerCut && <AlertChip label="Power cut" />}
                {device.lowVoltage && <AlertChip label="Low voltage" />}
                {device.overSpeed && <AlertChip label="Over speed" />}
                {!alert && <Text style={styles.normalLabel}>✓ Normal</Text>}
            </View>

            <View style={styles.deviceFooter}>
                <Text style={styles.footerText} numberOfLines={1}>
                    📍 {device.latitude !== null && device.longitude !== null
                        ? `${device.latitude.toFixed(4)}, ${device.longitude.toFixed(4)}`
                        : 'No GPS fix'}
                </Text>
                <Text style={styles.footerText}>{formatDateTime(device.gpsDate)}</Text>
            </View>
            <Text style={styles.detailsHint}>Tap to view all parameters</Text>
        </TouchableOpacity>
    );
}

function Vital({ icon, label, value, color = Colors.textPrimary }) {
    return (
        <View style={styles.vital}>
            <Text style={styles.vitalIcon}>{icon}</Text>
            <View style={styles.vitalCopy}>
                <Text style={styles.vitalLabel}>{label}</Text>
                <Text style={[styles.vitalValue, { color }]}>{value}</Text>
            </View>
        </View>
    );
}

function AlertChip({ label }) {
    return (
        <View style={styles.alertChip}>
            <Text style={styles.alertChipText}>⚠ {label}</Text>
        </View>
    );
}

function ParameterSection({ title, rows }) {
    return (
        <View style={styles.parameterSection}>
            <Text style={styles.parameterSectionTitle}>{title}</Text>
            {rows.map(([label, value, tone]) => (
                <View key={label} style={styles.parameterRow}>
                    <Text style={styles.parameterLabel}>{label}</Text>
                    <Text style={[styles.parameterValue, tone && { color: tone }]}>{value}</Text>
                </View>
            ))}
        </View>
    );
}

function DeviceDetailModal({ device, onClose }) {
    if (!device) return null;

    const yesNo = (value, yes = 'Yes', no = 'No') => value ? yes : no;
    const statusColor = (value, badIsActive = true) => (
        value === badIsActive ? Colors.danger : Colors.success
    );
    const rows = [
        {
            title: '🔐 Lock & Security',
            values: [
                ['Device Lock', device.lockState, device.isLocked ? Colors.success : Colors.warning],
                ['Motor Lock', yesNo(device.motorLock, 'Engaged', 'Released')],
                ['Steel Wire Lock', yesNo(device.steelWireLock, 'Engaged', 'Released')],
                ['Lock Tampering', yesNo(device.lockTampering, 'Detected', 'Normal'), statusColor(device.lockTampering)],
                ['Case Tampering', yesNo(device.caseTampering, 'Detected', 'Normal'), statusColor(device.caseTampering)],
                ['Steel Wire Cut', yesNo(device.steelWireCut, 'Detected', 'Normal'), statusColor(device.steelWireCut)],
                ['Vibration', yesNo(device.vibration, 'Detected', 'Normal'), statusColor(device.vibration)],
            ],
        },
        {
            title: '🔋 Power',
            values: [
                ['Battery Level', device.batteryLevel === null ? '—' : `${device.batteryLevel}%`],
                ['Power Cut', yesNo(device.powerCut, 'Cut', 'OK'), statusColor(device.powerCut)],
                ['Low Voltage', yesNo(device.lowVoltage, 'Low', 'OK'), statusColor(device.lowVoltage)],
                ['Power Under Voltage', yesNo(device.powerUnderVoltage, 'Low', 'OK'), statusColor(device.powerUnderVoltage)],
                ['Power Down', yesNo(device.powerDown, 'Down', 'OK'), statusColor(device.powerDown)],
                ['Power Mode', yesNo(device.powerMode, 'On', 'Off')],
            ],
        },
        {
            title: '📍 Position & Motion',
            values: [
                ['Latitude', device.latitude === null ? '—' : device.latitude.toFixed(5)],
                ['Longitude', device.longitude === null ? '—' : device.longitude.toFixed(5)],
                ['Speed', `${device.speed} km/h`],
                ['Altitude', `${device.altitude} m`],
                ['Direction', `${device.direction}°`],
                ['Ignition', yesNo(device.ignition, 'On', 'Off')],
            ],
        },
        {
            title: '🛰️ GPS / GNSS',
            values: [
                ['GPS Fixed', yesNo(device.gpsFixed, 'Fixed', 'No fix'), device.gpsFixed ? Colors.success : Colors.warning],
                ['Used Satellites', device.usedSatellite === null ? '—' : String(device.usedSatellite)],
                ['GNSS Fault', yesNo(device.gnssFault, 'Fault', 'OK'), statusColor(device.gnssFault)],
                ['Antenna Disconnect', yesNo(device.gnssAntennaDisconnect, 'Disconnected', 'OK'), statusColor(device.gnssAntennaDisconnect)],
                ['Antenna Short', yesNo(device.gnssAntennaShort, 'Short', 'OK'), statusColor(device.gnssAntennaShort)],
            ],
        },
        {
            title: '📶 Network',
            values: [
                ['Signal Strength', device.networkStrength === null ? '—' : `${device.networkStrength}/31`],
                ['Cell ID', device.cellId || '—'],
                ['LAC', device.lac || '—'],
                ['MCC', device.mcc || '—'],
                ['MNC', device.mnc || '—'],
                ['LBS', yesNo(device.lbs, 'On', 'Off')],
            ],
        },
        {
            title: '🚨 Alarms',
            values: [
                ['SOS', yesNo(device.sos, 'Active', 'Normal'), statusColor(device.sos)],
                ['Over Speed', yesNo(device.overSpeed, 'Active', 'Normal'), statusColor(device.overSpeed)],
                ['Collision', yesNo(device.collision, 'Active', 'Normal'), statusColor(device.collision)],
                ['Fatigue', yesNo(device.fatigue, 'Active', 'Normal'), statusColor(device.fatigue)],
                ['Danger', yesNo(device.danger, 'Active', 'Normal'), statusColor(device.danger)],
                ['Rollover', yesNo(device.rollover, 'Active', 'Normal'), statusColor(device.rollover)],
            ],
        },
        {
            title: 'ℹ️ Device & Timestamps',
            values: [
                ['Device No', device.deviceNo],
                ['IMEI', device.imei || '—'],
                ['Hardware Version', device.hardwareVersion || '—'],
                ['Historic Data', yesNo(device.historicData, 'Yes', 'Live')],
                ['GPS Time', formatDateTime(device.gpsDate)],
                ['Received At', formatDateTime(device.receivedAt)],
            ],
        },
    ];

    return (
        <Modal visible transparent animationType="slide" onRequestClose={onClose}>
            <View style={styles.modalBackdrop}>
                <View style={styles.modalCard}>
                    <View style={styles.modalHeader}>
                        <View style={styles.modalTitleWrap}>
                            <Text style={styles.modalTitle}>{device.deviceNo}</Text>
                            <Text style={styles.modalSubtitle}>{device.orgName || '—'}{device.imei ? ` · IMEI ${device.imei}` : ''}</Text>
                        </View>
                        <TouchableOpacity onPress={onClose} style={styles.closeButton} accessibilityLabel="Close device details">
                            <Text style={styles.closeButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>
                    <ScrollView contentContainerStyle={styles.modalBody} showsVerticalScrollIndicator={false}>
                        {rows.map((section) => (
                            <ParameterSection key={section.title} title={section.title} rows={section.values} />
                        ))}
                    </ScrollView>
                    <TouchableOpacity style={styles.modalCloseAction} onPress={onClose}>
                        <Text style={styles.modalCloseActionText}>Close details</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    );
}

export default function DeviceDashboardScreen() {
    const [accountOptions, setAccountOptions] = useState([]);
    const [selectedAccount, setSelectedAccount] = useState(null);
    const [devices, setDevices] = useState([]);
    const [loadingAccounts, setLoadingAccounts] = useState(true);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [lastUpdated, setLastUpdated] = useState(null);
    const [fetchError, setFetchError] = useState('');
    const [selectedDevice, setSelectedDevice] = useState(null);

    useEffect(() => {
        let cancelled = false;

        const loadAccounts = async () => {
            try {
                const [hierarchyResponse, userAccountId, storedAccountId] = await Promise.all([
                    getAccountHierarchy(),
                    getStoredAccountId(),
                    AsyncStorage.getItem('selectedAccountId'),
                ]);
                if (cancelled) return;

                const accounts = Array.isArray(hierarchyResponse?.data)
                    ? hierarchyResponse.data
                        .map((account) => ({
                            label: String(account.value || account.name || account.label || account.id),
                            value: Number(account.id ?? account.value),
                        }))
                        .filter((account) => account.value > 0)
                    : [];

                if (accounts.length === 0 && userAccountId > 0) {
                    accounts.push({ label: `Account ${userAccountId}`, value: userAccountId });
                }

                setAccountOptions(accounts);
                const preferredId = Number(storedAccountId || userAccountId);
                const selected = accounts.find((account) => account.value === preferredId) || accounts[0];
                if (selected) setSelectedAccount(selected.value);
                else setFetchError(hierarchyResponse?.message || 'No accounts are available for this user.');
            } catch (error) {
                console.error('Device dashboard account load failed:', error);
                if (!cancelled) setFetchError('Unable to load accounts. Please try again.');
            } finally {
                if (!cancelled) setLoadingAccounts(false);
            }
        };

        loadAccounts();
        return () => {
            cancelled = true;
        };
    }, []);

    const fetchDevices = useCallback(async (silent = false, cancelledRef) => {
        if (!selectedAccount) {
            setLoading(false);
            setDevices([]);
            return;
        }

        try {
            if (silent) setRefreshing(true);
            else setLoading(true);
            const records = await getDeviceDashboardBatch(selectedAccount);
            if (cancelledRef?.current) return;
            setDevices(records.map(mapDevice));
            setLastUpdated(new Date());
            setFetchError('');
        } catch (error) {
            if (cancelledRef?.current) return;
            const message = getErrorMessage(error);
            console.error('Device dashboard fetch failed:', error);
            setFetchError(message);
        } finally {
            if (!cancelledRef?.current) {
                setLoading(false);
                setRefreshing(false);
            }
        }
    }, [selectedAccount]);

    useEffect(() => {
        if (!selectedAccount) {
            if (!loadingAccounts) setLoading(false);
            return undefined;
        }

        const cancelledRef = { current: false };
        setDevices([]);
        setFetchError('');
        void fetchDevices(false, cancelledRef);
        const timer = setInterval(() => {
            void fetchDevices(true, cancelledRef);
        }, POLL_INTERVAL);

        return () => {
            cancelledRef.current = true;
            clearInterval(timer);
        };
    }, [fetchDevices, loadingAccounts, selectedAccount]);

    const filteredDevices = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();
        if (!query) return devices;
        return devices.filter((device) => (
            device.deviceNo.toLowerCase().includes(query) ||
            device.imei.toLowerCase().includes(query) ||
            device.orgName.toLowerCase().includes(query)
        ));
    }, [devices, searchQuery]);

    const summary = useMemo(() => {
        const locked = devices.filter((device) => device.isLocked).length;
        return {
            total: devices.length,
            locked,
            unlocked: devices.length - locked,
            alerts: devices.filter(hasAlert).length,
        };
    }, [devices]);

    const handleAccountChange = useCallback(async (value) => {
        setSelectedAccount(value);
        try {
            await AsyncStorage.setItem('selectedAccountId', String(value));
        } catch (error) {
            console.error('Failed to save selected device dashboard account:', error);
        }
    }, []);

    const listHeader = (
        <View>
            <View style={styles.pageTitleBlock}>
                <Text style={styles.pageTitle}>Device Dashboard</Text>
                <Text style={styles.pageSubtitle}>Live parameters of E-lock & portable devices</Text>
            </View>

            <AccountDropdown
                items={accountOptions.map((account) => ({
                    label: account.label,
                    value: account.value,
                }))}
                value={selectedAccount}
                onChangeValue={handleAccountChange}
                loading={loadingAccounts}
            />

            <View style={styles.searchRow}>
                <View style={styles.searchBox}>
                    <Text style={styles.searchIcon}>⌕</Text>
                    <TextInput
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder="Search device no, IMEI or organization"
                        placeholderTextColor="#9CA3AF"
                        style={styles.searchInput}
                        autoCapitalize="none"
                    />
                    {searchQuery.length > 0 && (
                        <Pressable onPress={() => setSearchQuery('')} accessibilityLabel="Clear search">
                            <Text style={styles.clearSearch}>✕</Text>
                        </Pressable>
                    )}
                </View>
                <TouchableOpacity
                    onPress={() => void fetchDevices(true)}
                    disabled={refreshing || !selectedAccount}
                    style={[styles.refreshButton, (refreshing || !selectedAccount) && styles.disabledButton]}
                    accessibilityLabel="Refresh device dashboard"
                >
                    {refreshing
                        ? <ActivityIndicator size="small" color={Colors.primary} />
                        : <Text style={styles.refreshIcon}>⟳</Text>}
                </TouchableOpacity>
            </View>

            <View style={styles.updatedRow}>
                <View style={styles.liveDot} />
                <Text style={styles.updatedText}>
                    {lastUpdated ? `Live · Updated ${formatDateTime(lastUpdated)}` : `Live · refreshes every ${POLL_INTERVAL / 1000}s`}
                </Text>
                {refreshing && <ActivityIndicator size="small" color={Colors.primary} />}
            </View>

            <View style={styles.metricsGrid}>
                <MetricCard icon="▣" label="Total Devices" value={summary.total} color="#7C3AED" />
                <MetricCard icon="🔒" label="Locked" value={summary.locked} color={Colors.success} />
                <MetricCard icon="🔓" label="Unlocked" value={summary.unlocked} color={Colors.warning} />
                <MetricCard icon="⚠️" label="Active Alerts" value={summary.alerts} color={Colors.danger} />
            </View>

            {fetchError ? (
                <View style={styles.errorBanner}>
                    <Text style={styles.errorIcon}>⚠</Text>
                    <Text style={styles.errorText}>{fetchError}</Text>
                </View>
            ) : null}
            <Text style={styles.deviceCount}>
                Devices <Text style={styles.deviceCountValue}>{filteredDevices.length}</Text>
                {searchQuery ? ` matching “${searchQuery}”` : ''}
            </Text>
        </View>
    );

    return (
        <SafeAreaView style={styles.safe}>
            <StatusBar barStyle="dark-content" backgroundColor={Colors.background} />
            <FlatList
                data={filteredDevices}
                keyExtractor={(item, index) => `${item.deviceNo}-${item.id}-${index}`}
                renderItem={({ item }) => (
                    <DeviceCard device={item} onPress={() => setSelectedDevice(item)} />
                )}
                ListHeaderComponent={listHeader}
                ListEmptyComponent={(
                    <View style={styles.emptyState}>
                        {loading || loadingAccounts
                            ? <ActivityIndicator size="large" color={Colors.primary} />
                            : <Text style={styles.emptyIcon}>{fetchError ? '⚠️' : '📡'}</Text>}
                        <Text style={styles.emptyTitle}>
                            {loading || loadingAccounts
                                ? 'Loading device parameters…'
                                : fetchError
                                    ? 'Unable to load devices'
                                    : selectedAccount
                                        ? 'No live device data available for this organization.'
                                        : 'Select an organization to view devices.'}
                        </Text>
                        {!loading && !loadingAccounts && fetchError ? (
                            <TouchableOpacity style={styles.retryButton} onPress={() => void fetchDevices()}>
                                <Text style={styles.retryButtonText}>Try again</Text>
                            </TouchableOpacity>
                        ) : null}
                    </View>
                )}
                contentContainerStyle={styles.listContent}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={() => void fetchDevices(true)}
                        tintColor={Colors.primary}
                    />
                }
                showsVerticalScrollIndicator={false}
            />
            <DeviceDetailModal device={selectedDevice} onClose={() => setSelectedDevice(null)} />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: Colors.background },
    listContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 28, flexGrow: 1 },
    pageTitleBlock: { marginBottom: 16 },
    pageTitle: { fontSize: 23, fontWeight: '800', color: Colors.textPrimary },
    pageSubtitle: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
    searchRow: { flexDirection: 'row', gap: 10, marginBottom: 4 },
    searchBox: {
        flex: 1,
        minHeight: 46,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        borderRadius: 11,
        borderWidth: 1,
        borderColor: Colors.lightGray,
        backgroundColor: Colors.white,
    },
    searchIcon: { fontSize: 23, color: Colors.gray, marginRight: 8 },
    searchInput: { flex: 1, color: Colors.textPrimary, fontSize: 13, paddingVertical: 8 },
    clearSearch: { color: Colors.gray, fontSize: 16, paddingLeft: 8 },
    refreshButton: {
        width: 46,
        minHeight: 46,
        borderRadius: 11,
        borderWidth: 1,
        borderColor: Colors.lightGray,
        backgroundColor: Colors.white,
        alignItems: 'center',
        justifyContent: 'center',
    },
    disabledButton: { opacity: 0.55 },
    refreshIcon: { color: Colors.primary, fontSize: 28, lineHeight: 32 },
    updatedRow: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 30, marginBottom: 8 },
    liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.success },
    updatedText: { flex: 1, fontSize: 11, color: Colors.textSecondary },
    metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 10 },
    metricCard: {
        width: '48.5%',
        minHeight: 112,
        backgroundColor: Colors.white,
        borderRadius: 13,
        padding: 12,
        marginBottom: 10,
        borderLeftWidth: 4,
        elevation: 2,
        shadowColor: '#000',
        shadowOpacity: 0.05,
        shadowRadius: 5,
    },
    metricIconWrap: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
    metricIcon: { fontSize: 15 },
    metricValue: { fontSize: 23, fontWeight: '800' },
    metricLabel: { fontSize: 11, color: Colors.textSecondary, marginTop: 2 },
    errorBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderWidth: 1, borderRadius: 10, padding: 11, marginBottom: 10 },
    errorIcon: { fontSize: 16, marginRight: 8 },
    errorText: { color: '#92400E', fontSize: 12, flex: 1 },
    deviceCount: { fontSize: 15, fontWeight: '700', color: Colors.textPrimary, marginTop: 2, marginBottom: 10 },
    deviceCountValue: { color: Colors.primary },
    deviceCard: {
        backgroundColor: Colors.white,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: '#E8EBF0',
        padding: 14,
        marginBottom: 12,
        elevation: 2,
        shadowColor: '#000',
        shadowOpacity: 0.05,
        shadowRadius: 6,
    },
    deviceCardAlert: { borderColor: '#FDA4AF' },
    deviceHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 12 },
    deviceTitleBlock: { flex: 1 },
    deviceTitle: { color: Colors.textPrimary, fontSize: 16, fontWeight: '800' },
    deviceSubtitle: { color: Colors.textSecondary, fontSize: 11, marginTop: 4 },
    pill: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
    pillText: { fontSize: 10, fontWeight: '800' },
    vitalsGrid: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#F0F1F4', paddingVertical: 10, marginBottom: 10 },
    vital: { width: '50%', flexDirection: 'row', alignItems: 'center', marginVertical: 4 },
    vitalIcon: { fontSize: 15, width: 27 },
    vitalCopy: { flex: 1 },
    vitalLabel: { color: Colors.textSecondary, fontSize: 10 },
    vitalValue: { fontSize: 12, fontWeight: '700', marginTop: 1 },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, minHeight: 22, marginBottom: 10 },
    alertChip: { backgroundColor: '#FFF1F2', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4 },
    alertChipText: { color: '#BE123C', fontSize: 10, fontWeight: '700' },
    normalLabel: { color: '#047857', backgroundColor: '#D1FAE5', borderRadius: 6, overflow: 'hidden', paddingHorizontal: 7, paddingVertical: 4, fontSize: 10, fontWeight: '700' },
    deviceFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    footerText: { flex: 1, color: Colors.textSecondary, fontSize: 10 },
    detailsHint: { color: Colors.primary, fontSize: 10, fontWeight: '700', textAlign: 'right', marginTop: 9 },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 36 },
    emptyIcon: { fontSize: 32, marginBottom: 8 },
    emptyTitle: { color: Colors.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 20 },
    retryButton: { marginTop: 14, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 8, backgroundColor: Colors.primary },
    retryButtonText: { color: Colors.white, fontWeight: '700', fontSize: 12 },
    modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    modalCard: { maxHeight: '92%', backgroundColor: Colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' },
    modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: Colors.white, borderBottomWidth: 1, borderColor: Colors.lightGray, paddingHorizontal: 18, paddingVertical: 15 },
    modalTitleWrap: { flex: 1, marginRight: 12 },
    modalTitle: { color: Colors.textPrimary, fontSize: 18, fontWeight: '800' },
    modalSubtitle: { color: Colors.textSecondary, fontSize: 11, marginTop: 3 },
    closeButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#F1F3F6', alignItems: 'center', justifyContent: 'center' },
    closeButtonText: { fontSize: 16, color: Colors.textPrimary },
    modalBody: { padding: 14, paddingBottom: 8 },
    parameterSection: { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: '#E8EBF0', paddingHorizontal: 13, paddingTop: 12, paddingBottom: 5, marginBottom: 10 },
    parameterSectionTitle: { color: Colors.primary, fontSize: 12, fontWeight: '800', marginBottom: 5 },
    parameterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F1F2F4' },
    parameterLabel: { color: Colors.textSecondary, flex: 1, fontSize: 11 },
    parameterValue: { color: Colors.textPrimary, flex: 1, textAlign: 'right', fontSize: 11, fontWeight: '700' },
    modalCloseAction: { marginHorizontal: 14, marginBottom: 14, marginTop: 4, paddingVertical: 12, borderRadius: 10, backgroundColor: Colors.primary, alignItems: 'center' },
    modalCloseActionText: { color: Colors.white, fontSize: 13, fontWeight: '800' },
});
