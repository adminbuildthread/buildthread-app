import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccent } from '@/components/accent-provider';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { awaabsDraftPreview } from '@/lib/awaabs';
import {
  checkFrequencyLabel,
  emptyDraft,
  fieldsForJobType,
  isFieldRequired,
  isFieldVisible,
  jobTypeById,
  previewFireDoorFrequency,
  validateJobDraft,
  type JobField,
  type JobTypeId,
} from '@/lib/job-types';

class CreateTimeoutError extends Error {
  constructor() {
    super('Saving is taking longer than usual. This screen will open the project when it finishes.');
    this.name = 'CreateTimeoutError';
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new CreateTimeoutError()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function saveErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  if (code.includes('permission-denied') || code.includes('unauthorized')) {
    return 'Firebase blocked this project. Allow writes to the projects collection in your security rules.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Could not create this project.';
}

export function JobDetailsForm({ jobType }: { jobType: JobTypeId }) {
  const definition = jobTypeById(jobType);
  const theme = useTheme();
  const accent = useAccent();
  const [values, setValues] = useState(() => emptyDraft(jobType));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [coverUri, setCoverUri] = useState('');
  const [coverBase64, setCoverBase64] = useState('');
  const [keyboardInset, setKeyboardInset] = useState(0);
  const scrollRef = useRef<{ scrollTo: (options: { y: number; animated?: boolean }) => void } | null>(null);
  const notesOffset = useRef(0);
  const notesFocused = useRef(false);
  const saveLock = useRef(false);
  const projectIdRef = useRef<string | null>(null);
  const frequency = jobType === 'fire-doors' ? previewFireDoorFrequency(values) : null;

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      setKeyboardInset(Math.max(0, event.endCoordinates.height - Spacing.four));
      if (notesFocused.current) {
        setTimeout(() => {
          scrollRef.current?.scrollTo({ y: Math.max(0, notesOffset.current - Spacing.three), animated: true });
        }, 160);
      }
    });
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardInset(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const update = (id: string, value: string) => {
    setValues((current) => ({ ...current, [id]: value }));
    setErrors((current) => {
      if (!current[id]) {
        return current;
      }
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  const createProject = async () => {
    if (saveLock.current) {
      return;
    }
    const result = validateJobDraft({ jobType, values });
    if (!result.ok) {
      setErrors(result.errors);
      setFormError('Add the missing details highlighted below.');
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }

    saveLock.current = true;
    setErrors({});
    setFormError('');
    setIsSaving(true);

    const openCreatedProject = (projectId: string) => {
      void import('@/lib/audit')
        .then(({ writeAudit }) =>
          writeAudit({
            projectId,
            action: 'project_created',
            summary: `${definition.title} project created.`,
          }),
        )
        .catch((error) => {
          console.warn('Could not record project creation.', error);
        });
      router.replace({ pathname: '/project/[id]', params: { id: projectId, name: result.project.name } });
    };

    const releaseSave = () => {
      saveLock.current = false;
      setIsSaving(false);
    };

    let save: Promise<{ id: string }> | null = null;
    try {
      const [{ newProjectId, saveNewProject }, { requireUserId }] = await Promise.all([
        import('@/lib/create-project'),
        import('@/lib/firebase-auth'),
      ]);
      projectIdRef.current ??= newProjectId();
      save = saveNewProject(result.project, requireUserId(), projectIdRef.current);
      const docRef = await withTimeout(save, 20000);
      if (coverBase64) {
        try {
          await uploadCoverPhoto(docRef.id, coverBase64);
        } catch (coverError) {
          Alert.alert('Cover photo was not saved', saveErrorMessage(coverError));
        }
      }
      openCreatedProject(docRef.id);
    } catch (error) {
      if (error instanceof CreateTimeoutError && save) {
        Alert.alert('Still creating', error.message);
        save.then(
          (docRef) => {
            void (coverBase64 ? uploadCoverPhoto(docRef.id, coverBase64).catch(() => undefined) : Promise.resolve()).finally(() =>
              openCreatedProject(docRef.id),
            );
          },
          (saveError: unknown) => {
            releaseSave();
            Alert.alert('Could not create project', saveErrorMessage(saveError));
          },
        );
        return;
      }
      releaseSave();
      Alert.alert('Could not create project', saveErrorMessage(error));
    }
  };

  const visibleFields = fieldsForJobType(jobType).filter((field) => isFieldVisible(field, values));
  const anyRequired = visibleFields.some((field) => isFieldRequired(field, values));
  const blocks: ReactNode[] = [];
  let lastSection = '';
  visibleFields.forEach((field) => {
    if (field.section !== lastSection) {
      lastSection = field.section;
      blocks.push(
        <ThemedText key={`section-${field.section}`} style={styles.section}>
          {field.section}
        </ThemedText>,
      );
    }
    const required = isFieldRequired(field, values);
    blocks.push(
      <View
        key={field.id}
        onLayout={
          field.kind === 'multiline'
            ? (event) => {
                notesOffset.current = event.nativeEvent.layout.y;
              }
            : undefined
        }>
        <FieldControl
          field={field}
          required={required}
          value={values[field.id] ?? ''}
          error={errors[field.id]}
          onChange={(next) => update(field.id, next)}
          onNotesFocus={() => {
            notesFocused.current = true;
            setTimeout(() => {
              scrollRef.current?.scrollTo({ y: Math.max(0, notesOffset.current - Spacing.three), animated: true });
            }, 80);
          }}
          onNotesBlur={() => {
            notesFocused.current = false;
          }}
        />
      </View>,
    );
  });

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={(node) => {
            scrollRef.current = node;
          }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Spacing.six + (Platform.OS === 'android' ? keyboardInset : 0) },
          ]}>
          <ThemedText type="small" themeColor="textSecondary">
            {definition.subtitle}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {anyRequired ? 'Required fields are marked with *.' : 'All of these are optional. You can save now.'}
          </ThemedText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={coverUri ? 'Replace cover photo' : 'Add a cover photo'}
            onPress={() => void pickCoverPhoto(setCoverUri, setCoverBase64)}
            style={[styles.cover, { backgroundColor: theme.backgroundElement, borderColor: theme.backgroundSelected }]}>
            {coverUri ? (
              <Image source={{ uri: coverUri }} style={styles.coverImage} contentFit="cover" accessibilityLabel="Cover photo" />
            ) : (
              <ThemedText type="small" themeColor="textSecondary">
                Add a cover photo
              </ThemedText>
            )}
          </Pressable>
          {formError ? (
            <View style={styles.banner}>
              <Text style={styles.bannerText}>{formError}</Text>
            </View>
          ) : null}
          {blocks}
          {jobType === 'fire-doors' ? (
            <View style={[styles.frequency, { backgroundColor: theme.backgroundElement, borderLeftColor: accent.color }]}>
              <ThemedText type="smallBold">Check frequency</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {frequency
                  ? checkFrequencyLabel(frequency, values.doorLocation)
                  : 'Choose the door type. Communal doors are quarterly. Flat entrance doors are annual when the building is over 11m. Other covers a loft conversion or a kitchen door.'}
              </ThemedText>
            </View>
          ) : null}
          {jobType === 'awaabs-law' ? (
            <View style={[styles.frequency, { backgroundColor: theme.backgroundElement, borderLeftColor: accent.color }]}>
              <ThemedText type="smallBold">Deadlines</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {awaabsDraftPreview(values)}
              </ThemedText>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: isSaving }}
            disabled={isSaving}
            onPress={() => void createProject()}
            style={[styles.submit, { backgroundColor: accent.color }, isSaving && styles.submitDisabled]}>
            {isSaving ? <ActivityIndicator color={accent.ink} /> : null}
            <Text style={[styles.submitLabel, { color: accent.ink }]}>{isSaving ? 'Creating' : 'Create project'}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

async function pickCoverPhoto(setUri: (uri: string) => void, setBase64: (value: string) => void) {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    Alert.alert('Photo access needed', 'Allow photo library access to add a cover photo.');
    return;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.7,
    allowsEditing: true,
    aspect: [4, 3],
    base64: true,
  });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset?.base64 || !asset.uri) {
    return;
  }
  setUri(asset.uri);
  setBase64(asset.base64);
}

async function uploadCoverPhoto(projectId: string, imageBase64: string) {
  const { decodeBase64, uploadJpeg } = await import('@/lib/upload-jpeg');
  const bytes = decodeBase64(imageBase64);
  if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new Error('The selected photo could not be read as an image.');
  }
  const [{ ref, getDownloadURL, getProjectStorage }, { requireIdToken, requireUserId }, { doc, updateDoc }, { getDb }] = await Promise.all([
    import('@/lib/firebase-storage'),
    import('@/lib/firebase-auth'),
    import('@/lib/firestore'),
    import('@/lib/firebase'),
  ]);
  const objectPath = `users/${requireUserId()}/projects/${projectId}/cover.jpg`;
  const storageRef = ref(getProjectStorage(), objectPath);
  await uploadJpeg(storageRef.bucket, objectPath, bytes, await requireIdToken());
  const coverPhotoUrl = await getDownloadURL(storageRef);
  await updateDoc(doc(getDb(), 'projects', projectId), { coverPhotoUrl, coverPhotoPath: objectPath });
}

function FieldControl({
  field,
  required,
  value,
  error,
  onChange,
  onNotesFocus,
  onNotesBlur,
}: {
  field: JobField;
  required: boolean;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  onNotesFocus: () => void;
  onNotesBlur: () => void;
}) {
  const theme = useTheme();
  const accent = useAccent();
  const label = required ? `${field.label} *` : field.label;

  return (
    <View style={styles.field}>
      <ThemedText type="smallBold">{label}</ThemedText>
      {field.helper ? (
        <ThemedText type="small" themeColor="textSecondary">
          {field.helper}
        </ThemedText>
      ) : null}
      {field.kind === 'boolean' ? (
        <View style={styles.booleanRow}>
          <BooleanOption label="Yes" selected={value === 'yes'} onPress={() => onChange('yes')} />
          <BooleanOption label="No" selected={value === 'no'} onPress={() => onChange('no')} />
        </View>
      ) : field.kind === 'choice' && field.optionsLayout === 'stack' ? (
        <View accessibilityRole="radiogroup" style={styles.stack}>
          {field.options?.map((option) => (
            <ChoiceRow
              key={option.value}
              label={option.label}
              subtitle={option.subtitle}
              selected={value === option.value}
              onPress={() => onChange(option.value)}
            />
          ))}
        </View>
      ) : field.kind === 'multi' ? (
        <View style={styles.stack}>
          {field.options?.map((option) => {
            const selected = splitMulti(value).includes(option.value);
            return (
              <ChoiceRow
                key={option.value}
                role="checkbox"
                label={option.label}
                subtitle={option.subtitle}
                selected={selected}
                onPress={() => onChange(toggleMulti(field, value, option.value))}
              />
            );
          })}
        </View>
      ) : field.kind === 'choice' ? (
        <View accessibilityRole="radiogroup" style={styles.chips}>
          {field.options?.map((option) => {
            const selected = value === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => onChange(option.value)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: selected ? accent.color : theme.backgroundElement,
                    borderColor: selected ? accent.color : theme.backgroundSelected,
                  },
                ]}>
                <Text style={[styles.chipLabel, { color: selected ? accent.ink : theme.text }]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={field.placeholder}
          placeholderTextColor={theme.textSecondary}
          autoCapitalize={field.autoCapitalize}
          autoCorrect={field.kind === 'multiline'}
          keyboardType={field.keyboard ?? 'default'}
          multiline={field.kind === 'multiline'}
          textAlignVertical={field.kind === 'multiline' ? 'top' : 'center'}
          onFocus={field.kind === 'multiline' ? onNotesFocus : undefined}
          onBlur={field.kind === 'multiline' ? onNotesBlur : undefined}
          style={[
            styles.input,
            field.kind === 'multiline' && styles.notes,
            {
              color: theme.text,
              backgroundColor: theme.backgroundElement,
              borderColor: error ? '#B42318' : theme.backgroundSelected,
            },
          ]}
        />
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function BooleanOption({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  const accent = useAccent();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.booleanOption,
        {
          backgroundColor: theme.backgroundElement,
          borderColor: selected ? accent.color : theme.backgroundSelected,
        },
      ]}>
      <ThemedText style={styles.booleanLabel}>{label}</ThemedText>
    </Pressable>
  );
}

function splitMulti(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function toggleMulti(field: JobField, value: string, id: string): string {
  const selected = new Set(splitMulti(value));
  if (selected.has(id)) {
    selected.delete(id);
  } else {
    selected.add(id);
  }
  return (field.options ?? [])
    .map((option) => option.value)
    .filter((option) => selected.has(option))
    .join(',');
}

function ChoiceRow({
  label,
  subtitle,
  selected,
  onPress,
  role = 'radio',
}: {
  label: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
  role?: 'radio' | 'checkbox';
}) {
  const theme = useTheme();
  const accent = useAccent();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ selected, checked: role === 'checkbox' ? selected : undefined }}
      onPress={onPress}
      style={[
        styles.choiceRow,
        {
          backgroundColor: theme.backgroundElement,
          borderColor: selected ? accent.color : theme.backgroundSelected,
        },
      ]}>
      <ThemedText style={styles.choiceLabel}>{label}</ThemedText>
      {subtitle ? (
        <ThemedText type="small" themeColor="textSecondary">
          {subtitle}
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: Spacing.four,
    gap: Spacing.three,
    paddingBottom: Spacing.six,
  },
  cover: {
    height: 140,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  section: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    marginTop: Spacing.two,
  },
  banner: {
    borderRadius: 14,
    backgroundColor: '#FEF3F2',
    padding: Spacing.three,
  },
  bannerText: {
    color: '#B42318',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
  },
  field: {
    gap: Spacing.one,
  },
  input: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
  notes: {
    minHeight: 120,
    paddingTop: Spacing.three,
  },
  error: {
    color: '#B42318',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  booleanRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  booleanOption: {
    flex: 1,
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  booleanLabel: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipLabel: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
  },
  stack: {
    gap: Spacing.two,
  },
  choiceRow: {
    minHeight: 64,
    borderRadius: 16,
    borderWidth: 2,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    justifyContent: 'center',
    gap: 2,
  },
  choiceLabel: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  frequency: {
    borderRadius: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#208AEF',
    padding: Spacing.three,
    gap: Spacing.one,
  },
  submit: {
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: '#208AEF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  submitDisabled: {
    opacity: 0.55,
  },
  submitLabel: {
    color: '#FFFFFF',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
  },
});
