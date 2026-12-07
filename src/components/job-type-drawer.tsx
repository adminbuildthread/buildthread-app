import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccent } from '@/components/accent-provider';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useJobTypeVisibility } from '@/hooks/use-job-type-visibility';
import { JOB_TYPES, type JobTypeId } from '@/lib/job-types';
import { isJobTypeShown } from '@/lib/job-type-visibility';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const OPEN_MS = 280;
const CLOSE_MS = 220;

function JobTypeSwitch({ on, locked, offColor }: { on: boolean; locked: boolean; offColor: string }) {
  const accent = useAccent();
  return (
    <View style={[styles.track, { backgroundColor: on ? accent.color : offColor }, locked && styles.trackLocked]}>
      <View style={[styles.knob, on && styles.knobOn]} />
    </View>
  );
}

export function JobTypeDrawer({
  visible,
  onClose,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  onSelect: (jobType: JobTypeId) => void;
}) {
  const isDark = useColorScheme() === 'dark';
  const accent = useAccent();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const panelWidth = Math.min(420, Math.max(280, Math.round(windowWidth * 0.86)));
  const panelWidthRef = useRef(panelWidth);
  const onCloseRef = useRef(onClose);
  const visibleRef = useRef(visible);
  const motionMs = useRef(OPEN_MS);
  const generation = useRef(0);
  const seenOpen = useRef(false);
  const translateX = useRef(new Animated.Value(-panelWidth)).current;
  const backdrop = useRef(new Animated.Value(0)).current;
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState(false);
  const { preference, jobTypes, setJobTypeShown, reload } = useJobTypeVisibility();

  useEffect(() => {
    panelWidthRef.current = panelWidth;
  }, [panelWidth]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    if (visible) {
      reload();
    }
  }, [reload, visible]);

  useEffect(() => {
    if (!modalVisible) {
      setEditing(false);
    }
  }, [modalVisible]);

  useEffect(() => {
    let active = true;
    const apply = (enabled: boolean) => {
      motionMs.current = enabled ? 0 : OPEN_MS;
    };
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) {
        apply(enabled);
      }
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', apply);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const token = ++generation.current;
    translateX.stopAnimation();
    backdrop.stopAnimation();
    if (visible) {
      seenOpen.current = true;
      translateX.setValue(-panelWidthRef.current);
      backdrop.setValue(0);
      setModalVisible(true);
      return;
    }
    if (!seenOpen.current) {
      return;
    }
    const duration = motionMs.current === 0 ? 0 : CLOSE_MS;
    Animated.parallel([
      Animated.timing(translateX, {
        toValue: -panelWidthRef.current,
        duration,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(backdrop, {
        toValue: 0,
        duration,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start(({ finished }) => {
      if (finished && token === generation.current && !visibleRef.current) {
        setModalVisible(false);
      }
    });
  }, [backdrop, translateX, visible]);

  useEffect(() => {
    if (!visible || !modalVisible) {
      return;
    }
    const duration = motionMs.current;
    const frame = requestAnimationFrame(() => {
      Animated.parallel([
        Animated.timing(translateX, {
          toValue: 0,
          duration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(backdrop, {
          toValue: 1,
          duration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
      ]).start();
    });
    return () => cancelAnimationFrame(frame);
  }, [backdrop, modalVisible, translateX, visible]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, gesture) =>
        gesture.dx < -14 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.3,
      onPanResponderMove: (_, gesture) => {
        const width = panelWidthRef.current || 1;
        const next = Math.min(0, Math.max(-width, gesture.dx));
        translateX.setValue(next);
        backdrop.setValue(1 + next / width);
      },
      onPanResponderRelease: (_, gesture) => {
        const width = panelWidthRef.current || 1;
        if (gesture.dx < -width * 0.28 || gesture.vx < -0.75) {
          onCloseRef.current();
          return;
        }
        const duration = motionMs.current;
        Animated.parallel([
          Animated.timing(translateX, {
            toValue: 0,
            duration,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
          }),
          Animated.timing(backdrop, {
            toValue: 1,
            duration,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
          }),
        ]).start();
      },
      onPanResponderTerminate: () => {
        Animated.timing(translateX, {
          toValue: 0,
          duration: motionMs.current,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }).start();
      },
    }),
  ).current;

  if (!modalVisible) {
    return null;
  }

  const panelColor = isDark ? '#1C1F26' : '#FFFFFF';
  const rowColor = isDark ? '#212225' : '#F0F0F3';
  const borderColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.08)';
  const switchOffColor = isDark ? '#2E3135' : '#E0E1E6';
  const listed = editing ? JOB_TYPES : jobTypes;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
      presentationStyle="overFullScreen">
      <View style={styles.fill}>
        <Animated.View pointerEvents="none" style={[styles.backdrop, { opacity: backdrop }]} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close job types"
          onPress={onClose}
          style={styles.dismissTarget}
        />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.panel,
            {
              width: panelWidth,
              backgroundColor: panelColor,
              borderRightColor: borderColor,
              paddingTop: insets.top + Spacing.three,
              paddingBottom: insets.bottom + Spacing.three,
              transform: [{ translateX }],
            },
          ]}
          {...panResponder.panHandlers}>
          <View style={styles.header}>
            <View style={styles.headerBar}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={editing ? 'Done editing job types' : 'Edit job types'}
                onPress={() => setEditing((current) => !current)}
                hitSlop={8}
                style={styles.editButton}>
                <Text style={[styles.editLabel, { color: accent.color }]}>{editing ? 'Done' : 'Edit'}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close job types"
                onPress={onClose}
                hitSlop={8}
                style={styles.closeButton}>
                <MaterialCommunityIcons name="chevron-left" size={26} color={isDark ? '#F8FAFC' : '#11181C'} />
                <Text style={[styles.closeLabel, isDark && styles.closeLabelDark]}>Close</Text>
              </Pressable>
            </View>
            <ThemedText style={styles.title}>{editing ? 'Job types' : 'Start new project'}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {editing ? 'Turn a job type off to hide it from this list.' : 'Choose a job type'}
            </ThemedText>
          </View>
          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            {listed.map((jobType) => {
              const express = jobType.express === true;
              const pinned = jobType.hideable === false;
              const shown = isJobTypeShown(jobType.id, preference);
              return (
                <Pressable
                  key={jobType.id}
                  accessibilityRole={editing ? 'switch' : 'button'}
                  accessibilityLabel={
                    editing
                      ? pinned
                        ? `${jobType.title}, always shown`
                        : jobType.title
                      : `${jobType.title}. ${jobType.subtitle}`
                  }
                  accessibilityState={editing ? { checked: shown, disabled: pinned } : undefined}
                  onPress={() => {
                    if (!editing) {
                      onSelect(jobType.id);
                      return;
                    }
                    if (pinned) {
                      return;
                    }
                    setJobTypeShown(jobType.id, !shown);
                  }}
                  style={({ pressed }) => [
                    styles.row,
                    express ? styles.expressRow : null,
                    {
                      backgroundColor: express ? (isDark ? '#10283A' : '#E8F4FE') : rowColor,
                      borderColor: express ? accent.color : borderColor,
                    },
                    pressed && !(editing && pinned) && styles.pressed,
                  ]}>
                  {express ? <View style={[styles.expressAccent, { backgroundColor: accent.color }]} /> : null}
                  <View style={[styles.iconWell, express && styles.expressIconWell]}>
                    <MaterialCommunityIcons name={jobType.icon as IconName} size={express ? 26 : 24} color={accent.color} />
                  </View>
                  <View style={styles.rowCopy}>
                    <ThemedText style={[styles.rowTitle, express && styles.expressTitle]}>{jobType.title}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {jobType.subtitle}
                    </ThemedText>
                    {editing && pinned ? (
                      <ThemedText type="small" themeColor="textSecondary">
                        Always shown
                      </ThemedText>
                    ) : null}
                  </View>
                  {editing ? (
                    <JobTypeSwitch on={shown} locked={pinned} offColor={switchOffColor} />
                  ) : (
                    <MaterialCommunityIcons name="chevron-right" size={22} color={isDark ? '#D0D5DD' : '#667085'} />
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  dismissTarget: {
    ...StyleSheet.absoluteFill,
  },
  panel: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
    shadowColor: '#0B1220',
    shadowOffset: { width: 8, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 16,
  },
  header: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.one,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  closeButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginRight: -Spacing.two,
    paddingLeft: Spacing.two,
  },
  editButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
    marginLeft: -Spacing.two,
  },
  editLabel: {
    color: '#208AEF',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
  },
  closeLabel: {
    color: '#11181C',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
  },
  closeLabelDark: {
    color: '#F8FAFC',
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
  },
  list: {
    flex: 1,
    marginTop: Spacing.three,
  },
  listContent: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
    gap: Spacing.two,
  },
  row: {
    minHeight: 84,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  expressRow: {
    borderWidth: 1,
    overflow: 'hidden',
    paddingLeft: Spacing.three + 4,
  },
  expressAccent: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: '#208AEF',
  },
  expressIconWell: {
    backgroundColor: 'rgba(32, 138, 239, 0.2)',
  },
  expressTitle: {
    fontStyle: 'italic',
  },
  pressed: {
    opacity: 0.85,
  },
  iconWell: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(32, 138, 239, 0.12)',
  },
  rowCopy: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
  },
  track: {
    width: 48,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  trackLocked: {
    opacity: 0.45,
  },
  knob: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
  },
  knobOn: {
    alignSelf: 'flex-end',
  },
});
