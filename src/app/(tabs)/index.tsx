import { Ionicons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  AppState,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccent } from '@/components/accent-provider';
import { JobTypeDrawer } from '@/components/job-type-drawer';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useProjects } from '@/hooks/use-projects';
import { accountName, greetingLine, msUntilNextGreeting } from '@/lib/greeting';
import { homePageStaysStill, nextCardOffset } from '@/lib/home-scroll';
import { formatPhotoAge, formatReminderWhen } from '@/utils/reminder-format';

function ScrollEdgeHint({
  isDark,
  style,
  label,
  onPress,
}: {
  isDark: boolean;
  style?: StyleProp<ViewStyle>;
  label: string;
  onPress: () => void;
}) {
  const accent = useAccent();
  return (
    <View style={[styles.scrollHint, style]} pointerEvents="box-none">
      <View
        pointerEvents="none"
        style={[
          styles.scrollHintFade,
          {
            backgroundImage: `linear-gradient(to right, ${isDark ? 'rgba(0,0,0,0)' : 'rgba(255,255,255,0)'} 15%, ${isDark ? '#000000' : '#ffffff'} 75%)`,
          },
        ]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={8}
        onPress={onPress}
        style={({ pressed }) => [styles.scrollHintChevron, { backgroundColor: accent.color }, pressed && styles.pressed]}>
        <Ionicons name="chevron-forward" size={16} color={accent.ink} />
      </Pressable>
    </View>
  );
}

function HomePageBody({
  scroll,
  onContentLayout,
  children,
}: {
  scroll: boolean;
  onContentLayout: (height: number) => void;
  children: ReactNode;
}) {
  const content = (
    <View collapsable={false} onLayout={(event) => onContentLayout(event.nativeEvent.layout.height)}>
      {children}
    </View>
  );
  if (!scroll) {
    return content;
  }
  return (
    <ScrollView
      style={styles.homeScroll}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="never"
      bounces={false}
      alwaysBounceVertical={false}
      overScrollMode="never"
      showsVerticalScrollIndicator>
      {content}
    </ScrollView>
  );
}

export default function HomeScreen() {
  const isDark = useColorScheme() === 'dark';
  const accent = useAccent();
  const insets = useSafeAreaInsets();
  const { projects, source, errorMessage } = useProjects();
  const [projectFilter, setProjectFilter] = useState<'active' | 'completed'>('active');
  const projectFilterRef = useRef(projectFilter);
  projectFilterRef.current = projectFilter;
  const [jobTypePickerOpen, setJobTypePickerOpen] = useState(false);
  const [complianceInteractive, setComplianceInteractive] = useState(true);
  const [listSettled, setListSettled] = useState(true);
  const [stripHeight, setStripHeight] = useState(0);
  const [pendingUploads, setPendingUploads] = useState(0);
  const [syncFailures, setSyncFailures] = useState(0);
  const [now, setNow] = useState(0);
  const [clock, setClock] = useState(() => new Date());
  const [accountNameText, setAccountNameText] = useState('');
  const [queuedThumbs, setQueuedThumbs] = useState<
    { projectId: string; locationId: string; stage: string; localUri: string }[]
  >([]);
  const [stageReminders, setStageReminders] = useState<
    { projectId: string; locationId: string; stage: string; triggerAt: number }[]
  >([]);
  const [isOnline, setIsOnline] = useState(true);
  const activeProjects = projects.filter((project) => project.status !== 'completed' && project.status !== 'archived');
  const completedProjects = projects.filter((project) => project.status === 'completed' || project.status === 'archived');
  const visibleProjects = projectFilter === 'completed' ? completedProjects : activeProjects;
  const hasVisibleProjects = visibleProjects.length > 0;
  const { width: screenWidth } = useWindowDimensions();
  const homeViewportHeight = useRef(0);
  const homeContentHeight = useRef(0);
  const homeScrollsRef = useRef(false);
  const [homeScrolls, setHomeScrolls] = useState(false);
  const publishHomeScroll = useCallback(() => {
    const next = !homePageStaysStill(
      homeContentHeight.current,
      homeViewportHeight.current,
      homeScrollsRef.current,
    );
    if (homeScrollsRef.current !== next) {
      homeScrollsRef.current = next;
      setHomeScrolls(next);
    }
  }, []);
  const measureHomeContent = useCallback(
    (height: number) => {
      homeContentHeight.current = height;
      publishHomeScroll();
    },
    [publishHomeScroll],
  );
  const emptyCardWidth = Math.min(CARD_WIDTH, Math.max(0, screenWidth - EMPTY_ROW_INSET));
  const projectStride = CARD_WIDTH + Spacing.three;
  const projectCenterInset = Math.max(0, (screenWidth - CARD_WIDTH) / 2);
  const snapShift = projectFilter === 'completed' ? SHRINK_DISTANCE : 0;
  const projectSnapOffsets = visibleProjects.map((_, index) => {
    const contentLeft = EXPANDED_LIST_INSET + index * projectStride - snapShift;
    return Math.max(0, Math.round(contentLeft - projectCenterInset));
  });
  const projectStopOffsets = [0, ...projectSnapOffsets.filter((offset) => offset > 0)];
  const scrollerRef = useRef<{ scrollTo: (options: { x: number; animated?: boolean }) => void } | null>(null);
  const pendingScrollerRef = useRef<{ scrollTo: (options: { x: number; animated?: boolean }) => void } | null>(null);
  const scrollOffsetRef = useRef(0);
  const contentWidthRef = useRef(0);
  const viewportWidthRef = useRef(0);
  const [showScrollHint, setShowScrollHint] = useState(false);
  const pendingOffsetRef = useRef(0);
  const pendingContentWidthRef = useRef(0);
  const pendingViewportWidthRef = useRef(0);
  const [showPendingScrollHint, setShowPendingScrollHint] = useState(false);
  const syncScrollHint = useCallback((offset: number) => {
    scrollOffsetRef.current = offset;
    const remaining = contentWidthRef.current - viewportWidthRef.current - offset;
    const next = remaining > 24;
    setShowScrollHint((current) => (current === next ? current : next));
  }, []);
  const syncPendingScrollHint = useCallback((offset: number) => {
    pendingOffsetRef.current = offset;
    const remaining = pendingContentWidthRef.current - pendingViewportWidthRef.current - offset;
    const next = remaining > 24;
    setShowPendingScrollHint((current) => (current === next ? current : next));
  }, []);
  const scrollProjectsByOne = () => {
    const maxOffset = contentWidthRef.current - viewportWidthRef.current;
    const target = nextCardOffset(scrollOffsetRef.current, projectStopOffsets, maxOffset);
    scrollerRef.current?.scrollTo({ x: target, animated: true });
  };
  const scrollPendingByOne = () => {
    const current = pendingOffsetRef.current;
    const maxOffset = pendingContentWidthRef.current - pendingViewportWidthRef.current;
    const target = nextCardOffset(current, [current + COMPLIANCE_CARD_STRIDE], maxOffset);
    pendingScrollerRef.current?.scrollTo({ x: target, animated: true });
  };
  const newestProjectId = useRef<string | undefined>(undefined);
  const appliedFilter = useRef(projectFilter);
  const cardFollowsScroll = useRef(true);
  const naturalStripHeight = useRef(0);
  const chromeAnimation = useRef<Animated.CompositeAnimation | null>(null);
  const [scrollX] = useState(() => new Animated.Value(0));
  const [listShift] = useState(() => new Animated.Value(0));
  const [complianceVisibility] = useState(() => new Animated.Value(1));

  const rememberStripHeight = useCallback((height: number) => {
    if (height > naturalStripHeight.current + 1) {
      naturalStripHeight.current = height;
      setStripHeight(height);
    }
  }, []);

  const resetProjectScroll = useCallback(() => {
    const collapsed = projectFilterRef.current === 'completed';
    chromeAnimation.current?.stop();
    cardFollowsScroll.current = !collapsed;
    scrollX.setValue(collapsed ? SHRINK_DISTANCE : 0);
    listShift.setValue(collapsed ? -SHRINK_DISTANCE : 0);
    complianceVisibility.setValue(collapsed ? 0 : 1);
    setComplianceInteractive(!collapsed);
    setListSettled(true);
    scrollerRef.current?.scrollTo({ x: 0, animated: false });
    syncScrollHint(0);
  }, [complianceVisibility, listShift, scrollX, syncScrollHint]);

  useFocusEffect(
    useCallback(() => {
      resetProjectScroll();
      const frame = requestAnimationFrame(resetProjectScroll);
      return () => cancelAnimationFrame(frame);
    }, [resetProjectScroll]),
  );

  useEffect(() => {
    const uncounted = projects.filter((project) => project.archivedLocationCount == null);
    if (source !== 'live' || uncounted.length === 0) {
      return;
    }
    let active = true;
    void Promise.all([import('@/lib/firestore'), import('@/lib/firebase')]).then(async ([{ collection, doc, getDocs, query, updateDoc, where }, { getDb }]) => {
      await Promise.all(
        uncounted.map(async (project) => {
          const snapshot = await getDocs(
            query(collection(getDb(), 'projects', project.id, 'locations'), where('archived', '==', true)),
          );
          if (!active) {
            return;
          }
          await updateDoc(doc(getDb(), 'projects', project.id), { archivedLocationCount: snapshot.size });
        }),
      );
    });
    return () => {
      active = false;
    };
  }, [projects, source]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      const next = new Date();
      setClock(next);
      timer = setTimeout(refresh, msUntilNextGreeting(next));
    };
    refresh();
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        if (timer) {
          clearTimeout(timer);
        }
        refresh();
      }
    });
    return () => {
      if (timer) {
        clearTimeout(timer);
      }
      subscription.remove();
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let unsubscribe = () => {};

      const loadName = async (email: string, displayName: string) => {
        const fallback = accountName(displayName, email);
        if (active && fallback) {
          setAccountNameText(fallback);
        }
        try {
          const [{ doc, getDoc }, { getDb }, { requireUserId }] = await Promise.all([
            import('@/lib/firestore'),
            import('@/lib/firebase'),
            import('@/lib/firebase-auth'),
          ]);
          const snapshot = await getDoc(doc(getDb(), 'settings', requireUserId()));
          const stored = snapshot.exists() ? snapshot.get('operativeName') : '';
          const name = accountName(typeof stored === 'string' ? stored : displayName, email);
          if (active && name) {
            setAccountNameText(name);
          }
        } catch {
          // Keep the signed-in name already shown.
        }
      };

      void import('@/lib/firebase-auth').then(({ getProjectAuth, onAuthStateChanged }) => {
        if (!active) {
          return;
        }
        unsubscribe = onAuthStateChanged(getProjectAuth(), (user) => {
          if (!active || !user) {
            return;
          }
          void loadName(user.email ?? '', user.displayName ?? '');
        });
      });

      return () => {
        active = false;
        unsubscribe();
      };
    }, []),
  );

  useEffect(() => {
    let active = true;
    const apply = (online: boolean) => {
      if (active) {
        setIsOnline(online);
      }
    };
    const readConnection = async () => {
      try {
        const state = await NetInfo.fetch();
        if (state.isConnected === false || state.type === 'none' || state.isInternetReachable === false) {
          apply(false);
          return;
        }
      } catch {
        apply(false);
        return;
      }
      if (Platform.OS === 'web') {
        apply(true);
        return;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      try {
        const response = await fetch('https://connectivitycheck.gstatic.com/generate_204', {
          method: 'GET',
          signal: controller.signal,
          cache: 'no-store',
        });
        apply(response.status === 204 || response.ok);
      } catch {
        apply(false);
      } finally {
        clearTimeout(timer);
      }
    };
    void readConnection();
    const unsubscribe = NetInfo.addEventListener(() => {
      void readConnection();
    });
    const poll = setInterval(() => {
      void readConnection();
    }, 4000);
    return () => {
      active = false;
      unsubscribe();
      clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    let unsubscribe = () => {};
    let active = true;
    void import('@/utils/offlineQueue').then(({ subscribeOfflineQueue }) => {
      if (!active) {
        return;
      }
      unsubscribe = subscribeOfflineQueue((items) => {
        setPendingUploads(items.length);
        setSyncFailures(items.filter((item) => item.syncError).length);
        setQueuedThumbs(
          items.map((item) => ({
            projectId: item.projectId,
            locationId: item.locationId,
            stage: item.stage,
            localUri: item.stampedUri,
          })),
        );
      });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let unsubscribe = () => {};
    let active = true;
    void import('@/utils/reminders').then(({ subscribeReminders }) => {
      if (!active) {
        return;
      }
      unsubscribe = subscribeReminders((items) => {
        const now = Date.now();
        setNow(now);
        setStageReminders(
          items
            .filter((item) => item.triggerAt > now)
            .map((item) => ({
              projectId: item.projectId,
              locationId: item.locationId,
              stage: item.stage,
              triggerAt: item.triggerAt,
            })),
        );
      });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const visibleFirstId = visibleProjects[0]?.id;
  useEffect(() => {
    const filterChanged = appliedFilter.current !== projectFilter;
    appliedFilter.current = projectFilter;
    const previousId = newestProjectId.current;
    newestProjectId.current = visibleFirstId;
    if (filterChanged || previousId === visibleFirstId || projectFilter === 'completed') {
      return;
    }
    cardFollowsScroll.current = true;
    scrollX.setValue(0);
    scrollerRef.current?.scrollTo({ x: 0, animated: false });
    syncScrollHint(0);
  }, [projectFilter, scrollX, syncScrollHint, visibleFirstId]);

  const filterReady = useRef(false);
  useEffect(() => {
    if (!filterReady.current) {
      filterReady.current = true;
      return;
    }
    const completed = projectFilter === 'completed';
    cardFollowsScroll.current = false;
    setComplianceInteractive(false);
    setListSettled(false);
    chromeAnimation.current?.stop();
    scrollerRef.current?.scrollTo({ x: 0, animated: false });
    syncScrollHint(0);
    // Width, height, and the list shift are layout or must stay on the same
    // clock as the existing scroll shrink, which already uses the JS driver.
    const animation = Animated.parallel([
      Animated.timing(scrollX, {
        toValue: completed ? SHRINK_DISTANCE : 0,
        duration: CARD_COLLAPSE_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(listShift, {
        toValue: completed ? -SHRINK_DISTANCE : 0,
        duration: CARD_COLLAPSE_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(complianceVisibility, {
        toValue: completed ? 0 : 1,
        duration: CARD_COLLAPSE_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]);
    chromeAnimation.current = animation;
    animation.start(({ finished }) => {
      if (!finished) {
        return;
      }
      setListSettled(true);
      if (projectFilterRef.current === 'active') {
        cardFollowsScroll.current = true;
        setComplianceInteractive(true);
      }
    });
  }, [complianceVisibility, listShift, projectFilter, scrollX, syncScrollHint]);
  const startWidth = scrollX.interpolate({
    inputRange: [0, SHRINK_DISTANCE],
    outputRange: [CARD_WIDTH, START_RAIL_WIDTH],
    extrapolate: 'clamp',
  });
  const startRadius = scrollX.interpolate({
    inputRange: [0, SHRINK_DISTANCE],
    outputRange: [CARD_RADIUS, 16],
    extrapolate: 'clamp',
  });
  const expandedOpacity = scrollX.interpolate({
    inputRange: [0, SHRINK_DISTANCE * 0.4],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  const collapsedOpacity = scrollX.interpolate({
    inputRange: [SHRINK_DISTANCE * 0.45, SHRINK_DISTANCE],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const complianceHeight =
    stripHeight > 0
      ? complianceVisibility.interpolate({
          inputRange: [0, 1],
          outputRange: [0, stripHeight],
        })
      : undefined;
  const onProjectScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = event.nativeEvent.contentOffset.x;
      syncScrollHint(x);
      if (!cardFollowsScroll.current) {
        return;
      }
      if (projectFilterRef.current === 'active' && visibleProjects.length === 0) {
        scrollX.setValue(0);
        if (x > 0.5) {
          scrollerRef.current?.scrollTo({ x: 0, animated: false });
        }
        return;
      }
      scrollX.setValue(x);
    },
    [scrollX, syncScrollHint, visibleProjects.length],
  );
  const openReport = (projectId: string, projectName: string) => {
    router.push({ pathname: '/report/[projectId]', params: { projectId, name: projectName } });
  };
  const statusLabel =
    source === 'sample' ? 'Sample projects' : source === 'loading' ? 'Connecting to Firestore' : source === 'error' ? errorMessage : null;
  const pendingCompliance = activeProjects
    .filter((project) => project.projectMode !== 'quick')
    .flatMap((project) =>
      (project.pendingCompliance ?? []).map((item) => {
        const queued = queuedThumbs.find(
          (photo) =>
            photo.projectId === project.id && photo.locationId === item.locationId && photo.stage === item.currentStage,
        );
        const reminder = stageReminders.find(
          (entry) =>
            entry.projectId === project.id &&
            entry.locationId === item.locationId &&
            entry.stage === item.nextStage &&
            entry.triggerAt > now,
        );
        return {
          ...item,
          projectId: project.id,
          projectName: project.name,
          thumbnailUrl: queued?.localUri || item.thumbnailUrl,
          reminderAt: reminder?.triggerAt,
        };
      }),
    )
    .sort((left, right) => {
      const leftTime = new Date(left.capturedAt).getTime();
      const rightTime = new Date(right.capturedAt).getTime();
      return (Number.isNaN(leftTime) ? 0 : leftTime) - (Number.isNaN(rightTime) ? 0 : rightTime);
    });

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View
          collapsable={false}
          style={styles.homeScroll}
          onLayout={(event) => {
            homeViewportHeight.current = event.nativeEvent.layout.height;
            publishHomeScroll();
          }}>
        <HomePageBody scroll={homeScrolls} onContentLayout={measureHomeContent}>
        <View style={styles.header}>
          <View style={styles.headerRow}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.brand}>
              BuildThread
            </ThemedText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Settings"
              onPress={() => router.push('/settings')}
              style={({ pressed }) => [
                styles.settingsButton,
                isDark ? styles.profileButtonDark : styles.profileButtonLight,
                pressed && styles.pressed,
              ]}>
              <Ionicons name="settings" size={22} color={accent.color} />
            </Pressable>
          </View>
          <ThemedText type="small" themeColor="textSecondary" style={styles.greeting}>
            {greetingLine(clock, accountNameText)}
          </ThemedText>
          <ThemedText style={styles.heading}>Your Projects</ThemedText>
          {pendingUploads > 0 ? (
            <ThemedText type="small" style={styles.pendingUploads}>
              {pendingUploads === 1 ? '1 photo waiting to sync' : `${pendingUploads} photos waiting to sync`}
              {syncFailures > 0
                ? syncFailures === 1
                  ? ' · 1 failed and can be retried from the job'
                  : ` · ${syncFailures} failed and can be retried from the job`
                : ''}
            </ThemedText>
          ) : null}
          {!isOnline && source !== 'sample' ? (
            <ThemedText type="small" themeColor="textSecondary">
              Offline. Saved photos will sync when you reconnect.
            </ThemedText>
          ) : statusLabel ? (
            <ThemedText
              type="small"
              themeColor="textSecondary"
              style={source === 'error' ? styles.errorLabel : undefined}>
              {statusLabel}
            </ThemedText>
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              Firestore <Text style={styles.liveStatus}>Live</Text>
            </ThemedText>
          )}
        </View>

        <View style={[styles.filter, isDark ? styles.filterDark : styles.filterLight]}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: projectFilter === 'active' }}
            onPress={() => setProjectFilter('active')}
            style={[
              styles.filterSegment,
              projectFilter === 'active' && [styles.filterSegmentSelected, { backgroundColor: accent.color }],
            ]}>
            <Text style={[styles.filterLabel, projectFilter === 'active' && [styles.filterLabelSelected, { color: accent.ink }]]}>
              Active ({activeProjects.length})
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: projectFilter === 'completed' }}
            onPress={() => setProjectFilter('completed')}
            style={[
              styles.filterSegment,
              projectFilter === 'completed' && [styles.filterSegmentSelected, { backgroundColor: accent.color }],
            ]}>
            <Text
              style={[styles.filterLabel, projectFilter === 'completed' && [styles.filterLabelSelected, { color: accent.ink }]]}>
              Completed ({completedProjects.length})
            </Text>
          </Pressable>
        </View>

        <View style={styles.projectRow}>
          <Animated.ScrollView
            ref={(node) => {
              scrollerRef.current = node;
            }}
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.scroller}
            contentContainerStyle={[
              styles.scrollerContent,
              hasVisibleProjects ? { paddingRight: projectCenterInset } : null,
            ]}
            scrollEnabled={hasVisibleProjects}
            bounces={hasVisibleProjects}
            alwaysBounceHorizontal={false}
            alwaysBounceVertical={false}
            directionalLockEnabled
            overScrollMode={hasVisibleProjects ? 'auto' : 'never'}
            scrollEventThrottle={16}
            nestedScrollEnabled={homeScrolls}
            snapToOffsets={listSettled && hasVisibleProjects ? projectStopOffsets : undefined}
            decelerationRate="normal"
            onScroll={onProjectScroll}
            onScrollEndDrag={onProjectScroll}
            onMomentumScrollEnd={onProjectScroll}
            onContentSizeChange={(width) => {
              contentWidthRef.current = width;
              syncScrollHint(scrollOffsetRef.current);
            }}
            onLayout={(event) => {
              viewportWidthRef.current = event.nativeEvent.layout.width;
              syncScrollHint(scrollOffsetRef.current);
            }}>
            <Animated.View style={[styles.projectStrip, { transform: [{ translateX: listShift }] }]}>
            {visibleProjects.map((project) => {
              return (
              <View key={project.id} style={styles.cardFrame}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    router.push({ pathname: '/project/[id]', params: { id: project.id, name: project.name } })
                  }
                  style={({ pressed }) => [
                    styles.card,
                    project.coverPhotoUrl ? styles.cardCovered : isDark ? styles.cardDark : styles.cardLight,
                    pressed && styles.pressed,
                  ]}>
                  {project.coverPhotoUrl ? (
                    <Image
                      source={{ uri: project.coverPhotoUrl }}
                      style={styles.cardCover}
                      contentFit="cover"
                      cachePolicy="none"
                      accessibilityLabel=""
                    />
                  ) : null}
                  {project.coverPhotoUrl ? <View pointerEvents="none" style={styles.cardScrim} /> : null}
                  <View style={[styles.statusRow, project.status === 'active' && styles.statusRowActive, styles.cardForeground]}>
                    <View style={[styles.statusDot, project.status === 'active' ? styles.statusDotActive : styles.statusDotComplete]} />
                    <Text
                      style={[
                        styles.statusLabel,
                        project.coverPhotoUrl && styles.statusLabelOnCover,
                        !project.coverPhotoUrl && (project.status === 'active' ? styles.statusLabelActive : styles.statusLabelComplete),
                        !project.coverPhotoUrl && isDark && project.status === 'active' && styles.statusLabelActiveDark,
                        !project.coverPhotoUrl && isDark && project.status !== 'active' && styles.statusLabelDark,
                      ]}>
                      {project.status === 'archived' ? 'Archived' : project.status === 'completed' ? 'Completed' : 'Active'}
                    </Text>
                  </View>
                  {project.status === 'completed' ? (
                    <Text style={[styles.projectName, styles.cardForeground, project.coverPhotoUrl ? styles.projectNameOnCover : isDark && styles.projectNameDark]} numberOfLines={2}>
                      {project.name}
                    </Text>
                  ) : (
                    <View style={styles.projectNameWrap} pointerEvents="none">
                      <Text style={[styles.projectName, styles.cardForeground, project.coverPhotoUrl ? styles.projectNameOnCover : isDark && styles.projectNameDark]} numberOfLines={2}>
                        {project.name}
                      </Text>
                    </View>
                  )}
                  {project.status === 'completed' && project.endDate ? (
                    <Text style={[styles.endDate, styles.endDateWithActions, isDark && styles.endDateDark]} numberOfLines={1}>
                      {project.endDate}
                    </Text>
                  ) : project.status === 'completed' ? (
                    <View />
                  ) : null}
                </Pressable>
                <View style={styles.cardActions} pointerEvents="box-none">
                  {(project.archivedLocationCount ?? 0) > 0 ? (
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Archived locations on ${project.name}`}
                      hitSlop={8}
                      onPress={() =>
                        router.push({ pathname: '/project/[id]', params: { id: project.id, name: project.name, archived: '1' } })
                      }
                      style={[styles.cardAction, isDark || project.coverPhotoUrl ? styles.cardActionDark : styles.cardActionLight]}>
                      <Ionicons name="archive-outline" size={22} color={isDark || project.coverPhotoUrl ? '#F8FAFC' : '#344054'} />
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${project.name}`}
                    hitSlop={8}
                    onPress={() => router.push({ pathname: '/edit-project/[id]', params: { id: project.id } })}
                    style={[styles.cardAction, isDark || project.coverPhotoUrl ? styles.cardActionDark : styles.cardActionLight]}>
                    <Ionicons name="create-outline" size={22} color={isDark || project.coverPhotoUrl ? '#F8FAFC' : '#344054'} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Report for ${project.name}`}
                    hitSlop={8}
                    onPress={() => openReport(project.id, project.name)}
                    style={[styles.cardAction, isDark || project.coverPhotoUrl ? styles.cardActionDark : styles.cardActionLight]}>
                    <Ionicons name="document-text-outline" size={22} color={isDark || project.coverPhotoUrl ? '#F8FAFC' : '#344054'} />
                  </TouchableOpacity>
                </View>
              </View>
              );
            })}
            {visibleProjects.length === 0 ? (
              <View
                style={[
                  styles.card,
                  styles.emptyCard,
                  { width: emptyCardWidth },
                  isDark ? styles.cardDark : styles.cardLight,
                ]}>
                <Text style={[styles.emptyTitle, isDark && styles.projectNameDark]}>
                  {projectFilter === 'completed' ? 'No completed jobs yet' : 'No active jobs'}
                </Text>
              </View>
            ) : null}
            </Animated.View>
          </Animated.ScrollView>

          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Start new project"
            onPress={() => setJobTypePickerOpen(true)}
            style={[styles.startCard, { width: startWidth, borderRadius: startRadius, backgroundColor: accent.color, shadowColor: accent.color }]}>
            <Animated.View style={[styles.expandedContent, { opacity: expandedOpacity }]} pointerEvents="none">
              <View style={styles.plusBadge}>
                <Text style={[styles.plus, { color: accent.ink }]}>+</Text>
              </View>
              <View style={styles.startTitleWrap}>
                <Text style={[styles.startTitleHorizontal, { color: accent.ink }]}>Start New Project</Text>
              </View>
            </Animated.View>
            <Animated.View style={[styles.collapsedContent, { opacity: collapsedOpacity }]} pointerEvents="none">
              <View style={styles.collapsedPlus}>
                <View style={styles.plusBadge}>
                  <Text style={[styles.plus, { color: accent.ink }]}>+</Text>
                </View>
              </View>
            </Animated.View>
          </AnimatedPressable>
          {hasVisibleProjects && showScrollHint ? (
            <ScrollEdgeHint
              isDark={isDark}
              style={styles.projectScrollHint}
              label="Show the next project"
              onPress={scrollProjectsByOne}
            />
          ) : null}
        </View>
        {pendingCompliance.length > 0 ? (
          <Animated.View
            collapsable={false}
            pointerEvents={complianceInteractive ? 'auto' : 'none'}
            accessibilityElementsHidden={!complianceInteractive}
            importantForAccessibility={complianceInteractive ? 'auto' : 'no-hide-descendants'}
            style={[
              styles.complianceClip,
              { opacity: complianceVisibility },
              complianceHeight != null ? { height: complianceHeight } : projectFilter === 'completed' ? { height: 0 } : null,
            ]}>
          <View
            style={styles.complianceSection}
            onLayout={(event) => rememberStripHeight(event.nativeEvent.layout.height)}>
            <Text style={[styles.complianceHeading, isDark && styles.complianceHeadingDark]}>Pending Compliance Photos</Text>
            <View style={styles.complianceScroller}>
            <ScrollView
              ref={(node) => {
                pendingScrollerRef.current = node;
              }}
              horizontal
              directionalLockEnabled
              alwaysBounceVertical={false}
              scrollEnabled={complianceInteractive}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.complianceRow}
              scrollEventThrottle={16}
              onScroll={(event) => syncPendingScrollHint(event.nativeEvent.contentOffset.x)}
              onContentSizeChange={(width) => {
                pendingContentWidthRef.current = width;
                syncPendingScrollHint(pendingOffsetRef.current);
              }}
              onLayout={(event) => {
                pendingViewportWidthRef.current = event.nativeEvent.layout.width;
                syncPendingScrollHint(pendingOffsetRef.current);
              }}>
              {pendingCompliance.map((item) => {
                const age = formatPhotoAge(item.capturedAt);
                const progression =
                  item.nextStage === 'during' ? 'Before ✓ → Needs During' : 'During ✓ → Needs After';
                return (
                  <Pressable
                    key={`${item.projectId}-${item.locationId}-${item.nextStage}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.projectName}, ${item.locationName}, ${progression}`}
                    onPress={() =>
                      router.push({
                        pathname: '/project/[id]',
                        params: { id: item.projectId, name: item.projectName },
                      })
                    }
                    style={[styles.complianceCard, isDark ? styles.complianceCardDark : styles.complianceCardLight]}>
                    <Image
                      source={{ uri: item.thumbnailUrl }}
                      style={styles.complianceThumb}
                      contentFit="cover"
                      accessibilityLabel={`${item.locationName} photo`}
                    />
                    <Text style={[styles.complianceProject, isDark && styles.complianceTextDark]} numberOfLines={1}>
                      {item.projectName}
                    </Text>
                    <Text style={[styles.complianceLocation, isDark && styles.complianceMutedDark]} numberOfLines={1}>
                      {item.locationName}
                    </Text>
                    <Text style={styles.complianceProgress}>{progression}</Text>
                    {age ? <Text style={[styles.complianceAge, isDark && styles.complianceMutedDark]}>{age}</Text> : null}
                    {item.reminderAt ? (
                      <View style={styles.complianceAlarm}>
                        <Text style={styles.complianceAlarmLabel}>⏰ {formatReminderWhen(item.reminderAt)}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
            {showPendingScrollHint ? (
              <ScrollEdgeHint
                isDark={isDark}
                style={styles.pendingScrollHint}
                label="Show the next compliance photo"
                onPress={scrollPendingByOne}
              />
            ) : null}
            </View>
          </View>
          </Animated.View>
        ) : null}
        </HomePageBody>
        </View>
        <View
          style={[
            styles.scanDock,
            isDark ? styles.scanDockDark : styles.scanDockLight,
            { paddingBottom: Math.max(insets.bottom, Spacing.three) },
          ]}>
          <View style={styles.dockRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Scan a location label"
              onPress={() => router.push('/scan-label')}
              style={[styles.scanButton, { backgroundColor: accent.color }]}>
              <Ionicons name="qr-code-outline" size={20} color={accent.ink} />
              <Text style={[styles.scanButtonLabel, { color: accent.ink }]}>Scan label</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Search"
              onPress={() => router.push('/search')}
              style={[styles.scanButton, { backgroundColor: accent.color }]}>
              <Ionicons name="search" size={20} color={accent.ink} />
              <Text style={[styles.scanButtonLabel, { color: accent.ink }]}>Search</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
      <JobTypeDrawer
        visible={jobTypePickerOpen}
        onClose={() => setJobTypePickerOpen(false)}
        onSelect={(jobType) => {
          setJobTypePickerOpen(false);
          router.push({ pathname: '/new-project/[jobType]', params: { jobType } });
        }}
      />
    </ThemedView>
  );
}

const CARD_WIDTH = 168;
const COMPLIANCE_CARD_WIDTH = 196;
const COMPLIANCE_CARD_STRIDE = COMPLIANCE_CARD_WIDTH + Spacing.two;
const CARD_HEIGHT = 176;
const PROJECT_ROW_HEIGHT = Spacing.two + CARD_HEIGHT + Spacing.four;
const CARD_RADIUS = 22;
const START_RAIL_WIDTH = 40;
const SHRINK_DISTANCE = CARD_WIDTH - START_RAIL_WIDTH;
const CARD_COLLAPSE_MS = 280;
const EXPANDED_LIST_INSET = Spacing.four + CARD_WIDTH + Spacing.two;
const EMPTY_ROW_INSET = EXPANDED_LIST_INSET + Spacing.four;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const cardShadow = {
  shadowColor: '#0B1220',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.12,
  shadowRadius: 18,
  elevation: 8,
} as const;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    paddingTop: Platform.OS === 'web' ? 76 : 0,
  },
  homeScroll: {
    flex: 1,
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    gap: Spacing.one,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: Spacing.two,
  },
  settingsButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanDock: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  scanDockLight: {
    backgroundColor: '#FFFFFF',
    borderTopColor: '#E4E4E7',
  },
  scanDockDark: {
    backgroundColor: '#000000',
    borderTopColor: '#2E3135',
  },
  dockRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  scanButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: '#208AEF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
  },
  scanButtonLabel: {
    color: '#FFFFFF',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
  },
  profileButtonLight: {
    backgroundColor: '#F0F0F3',
  },
  profileButtonDark: {
    backgroundColor: '#212225',
  },
  brand: {
    fontSize: 17,
    lineHeight: 22,
  },
  greeting: {
    fontStyle: 'italic',
    paddingRight: Spacing.two,
  },
  heading: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
  },
  pendingUploads: {
    color: '#B54708',
    fontWeight: '700',
  },
  liveStatus: {
    color: '#12B76A',
    fontWeight: '700',
  },
  offlineStatus: {
    color: '#B42318',
    fontWeight: '700',
  },
  errorLabel: {
    color: '#B42318',
  },
  filter: {
    flexDirection: 'row',
    marginHorizontal: Spacing.four,
    marginTop: Spacing.three,
    marginBottom: Spacing.two,
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  filterLight: {
    backgroundColor: '#F0F0F3',
  },
  filterDark: {
    backgroundColor: '#212225',
  },
  filterSegment: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
  },
  filterSegmentSelected: {
    backgroundColor: '#208AEF',
  },
  filterLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    color: '#60646C',
  },
  filterLabelSelected: {
    color: '#FFFFFF',
  },
  projectRow: {
    position: 'relative',
  },
  scrollHint: {
    position: 'absolute',
    right: 0,
    zIndex: 3,
    width: 72,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  projectScrollHint: {
    top: Spacing.two,
    height: CARD_HEIGHT,
  },
  pendingScrollHint: {
    top: 0,
    bottom: Spacing.three,
  },
  scrollHintFade: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  scrollHintChevron: {
    width: 28,
    height: 28,
    marginRight: 8,
    borderRadius: 14,
    backgroundColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  complianceSection: {
    paddingTop: Spacing.two,
    gap: Spacing.two,
  },
  complianceScroller: {
    position: 'relative',
  },
  complianceHeading: {
    paddingHorizontal: Spacing.four,
    color: '#11181C',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  complianceHeadingDark: {
    color: '#F8FAFC',
  },
  complianceRow: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.three,
    gap: Spacing.two,
  },
  complianceCard: {
    width: COMPLIANCE_CARD_WIDTH,
    borderRadius: 16,
    padding: Spacing.two,
    gap: 4,
  },
  complianceCardLight: {
    backgroundColor: '#F0F0F3',
  },
  complianceCardDark: {
    backgroundColor: '#212225',
  },
  complianceThumb: {
    width: '100%',
    height: 84,
    borderRadius: 12,
    backgroundColor: '#E4E4E7',
  },
  complianceProject: {
    color: '#11181C',
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
  },
  complianceTextDark: {
    color: '#F8FAFC',
  },
  complianceLocation: {
    color: '#475467',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  complianceMutedDark: {
    color: '#D0D5DD',
  },
  complianceProgress: {
    color: '#208AEF',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
  complianceAge: {
    color: '#667085',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  complianceAlarm: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: '#FEF0C7',
  },
  complianceAlarmLabel: {
    color: '#B54708',
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
  scroller: {
    flexGrow: 0,
    height: PROJECT_ROW_HEIGHT,
    overflow: 'hidden',
  },
  scrollerContent: {
    paddingLeft: EXPANDED_LIST_INSET,
    paddingRight: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.four,
  },
  projectStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
  },
  complianceClip: {
    overflow: 'hidden',
  },
  pressed: {
    opacity: 0.85,
  },
  startCard: {
    position: 'absolute',
    left: Spacing.four,
    top: Spacing.two,
    zIndex: 2,
    height: CARD_HEIGHT,
    overflow: Platform.OS === 'android' ? 'hidden' : 'visible',
    backgroundColor: '#208AEF',
    shadowColor: '#208AEF',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 12,
  },
  expandedContent: {
    flex: 1,
    padding: Spacing.three,
  },
  startTitleWrap: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  plusBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  plus: {
    color: '#FFFFFF',
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '500',
    marginTop: -2,
  },
  startTitleHorizontal: {
    color: '#FFFFFF',
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
  },
  collapsedContent: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  collapsedPlus: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardFrame: {
    position: 'relative',
  },
  cardActions: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardAction: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardActionLight: {
    backgroundColor: 'rgba(15, 23, 42, 0.06)',
  },
  cardActionDark: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  card: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    borderRadius: CARD_RADIUS,
    padding: Spacing.three,
    justifyContent: 'space-between',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    ...cardShadow,
  },
  cardCovered: {
    backgroundColor: '#111111',
    borderColor: 'transparent',
  },
  cardCover: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    zIndex: 0,
  },
  cardScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    zIndex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  cardForeground: {
    zIndex: 2,
  },
  cardLight: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(15, 23, 42, 0.06)',
  },
  cardDark: {
    backgroundColor: '#1C1F26',
    borderColor: 'rgba(255, 255, 255, 0.08)',
    shadowOpacity: 0.4,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusRowActive: {
    marginTop: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusDotActive: {
    backgroundColor: '#208AEF',
  },
  statusDotComplete: {
    backgroundColor: '#12B76A',
  },
  statusLabelOnCover: {
    color: '#FFFFFF',
  },
  projectNameOnCover: {
    color: '#FFFFFF',
  },
  statusLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  statusLabelActive: {
    color: '#175CD3',
  },
  statusLabelActiveDark: {
    color: '#84CAFF',
  },
  statusLabelComplete: {
    color: '#067647',
  },
  statusLabelDark: {
    color: '#6CE9A6',
  },
  endDate: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: '#475467',
  },
  endDateDark: {
    color: '#D0D5DD',
  },
  endDateWithActions: {
    marginRight: 96,
  },
  emptyCard: {
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: '#475467',
  },
  projectNameWrap: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  projectName: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    color: '#0F172A',
  },
  projectNameDark: {
    color: '#F8FAFC',
  },
});

