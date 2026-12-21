import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  AGENT_COLORS,
  AGENT_EMOJIS,
  DEFAULT_AGENT_COLOR,
  DEFAULT_AGENT_EMOJI,
  type Agent,
  type ApprovalMode,
  type CreateAgentInput,
  type ModelsResponse,
  type UpdateAgentInput,
} from '@openbot-mobile/contracts';
import { Text } from './Text';
import {
  Button,
  Card,
  Field,
  ListRow,
  SectionTitle,
  Segmented,
  Sheet,
  Spinner,
  SwitchRow,
} from './ui';
import { getApiClient } from '../lib/client';
import { describeApiError } from '../lib/api';
import { useData } from '../store/data';
import { useSettings } from '../store/settings';
import { translate } from '../lib/i18n';
import { autoTextStyle, isolate, isolateLtr as l } from '../lib/bidi';
import { monoFont, radius, spacing, usePalette } from '../lib/theme';

const WORKSPACE_RE = /^[A-Za-z0-9._-]{1,48}$/;

interface AgentFormProps {
  mode: 'new' | 'edit';
  agent?: Agent;
}

export function AgentForm({ mode, agent }: AgentFormProps) {
  const router = useRouter();
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const defaultApprovalMode = useSettings((s) => s.defaultApprovalMode);
  const t = (key: string, params?: Record<string, string | number>) => translate(lang, key, params);

  const [name, setName] = useState(agent?.name ?? '');
  const [emoji, setEmoji] = useState(agent?.emoji ?? DEFAULT_AGENT_EMOJI);
  const [color, setColor] = useState(agent?.color ?? DEFAULT_AGENT_COLOR);
  const [description, setDescription] = useState(agent?.description ?? '');
  const [instructions, setInstructions] = useState(agent?.instructions ?? '');
  const [workspaceName, setWorkspaceName] = useState('');
  const [pinned, setPinned] = useState(agent?.pinned ?? false);
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>(
    agent?.approvalMode ?? defaultApprovalMode,
  );
  const [model, setModel] = useState<string | null>(agent?.model ?? null);
  const [effort, setEffort] = useState<string>(agent?.effort ?? 'default');
  const [agentMode, setAgentMode] = useState<string>(agent?.mode ?? 'default');
  const [models, setModels] = useState<ModelsResponse | null>(null);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [modelSheet, setModelSheet] = useState(false);
  const [modelQuery, setModelQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ name?: string; workspace?: string }>({});
  const [saving, setSaving] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const loadModels = async () => {
    setModelsLoading(true);
    setModelsError(null);
    try {
      const res = await getApiClient().getModels();
      setModels(res);
      if (!res.available && res.error) setModelsError(res.error);
    } catch (err) {
      const d = describeApiError(err);
      setModelsError(translate(lang, d.key));
    } finally {
      setModelsLoading(false);
    }
  };

  useEffect(() => {
    void loadModels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const effortOptions = useMemo(() => {
    const list = ['default', ...(models?.efforts ?? ['low', 'high', 'max']).filter((e) => e !== 'default')];
    return Array.from(new Set(list));
  }, [models]);

  const effortLabel = (value: string): string => {
    switch (value) {
      case 'default':
        return t('formEffortDefault');
      case 'low':
        return t('formEffortLow');
      case 'high':
        return t('formEffortHigh');
      case 'max':
        return t('formEffortMax');
      default:
        return value;
    }
  };

  const modelName = (value: string | null): string => {
    if (!value) return t('formModelDefault');
    const found = models?.models.find((m) => m.value === value);
    return found?.name ?? value;
  };

  const filteredModels = useMemo(() => {
    const q = modelQuery.trim().toLowerCase();
    if (!q) return models?.models ?? [];
    return (models?.models ?? []).filter(
      (m) => m.name.toLowerCase().includes(q) || m.value.toLowerCase().includes(q),
    );
  }, [models, modelQuery]);

  const validate = (): boolean => {
    const next: { name?: string; workspace?: string } = {};
    if (!name.trim()) next.name = t('formNameRequired');
    if (mode === 'new' && workspaceName.trim() && !WORKSPACE_RE.test(workspaceName.trim())) {
      next.workspace = t('formWorkspaceInvalid');
    }
    setFieldError(next);
    return Object.keys(next).length === 0;
  };

  const save = async () => {
    setError(null);
    if (!validate()) return;
    setSaving(true);
    try {
      const api = getApiClient();
      if (mode === 'new') {
        const input: CreateAgentInput = {
          name: name.trim(),
          emoji,
          color,
          description: description.trim(),
          instructions: instructions.trim(),
          provider: 'opencode',
          model: model || null,
          effort: effort === 'default' ? null : effort,
          mode: agentMode === 'default' ? null : agentMode,
          approvalMode,
          pinned,
        };
        const ws = workspaceName.trim();
        if (ws) input.workspaceName = ws;
        const created = await api.createAgent(input);
        await useData.getState().refreshAgents();
        useData.getState().toast(t('formCreated'), 'success');
        router.replace({ pathname: '/agent/[id]', params: { id: created.agent.id } });
      } else if (agent) {
        const patch: UpdateAgentInput = {
          name: name.trim(),
          emoji,
          color,
          description: description.trim(),
          instructions: instructions.trim(),
          model: model || null,
          effort: effort === 'default' ? null : effort,
          mode: agentMode === 'default' ? null : agentMode,
          approvalMode,
          pinned,
        };
        await api.updateAgent(agent.id, patch);
        await useData.getState().refreshAgents();
        useData.getState().toast(t('formSaved'), 'success');
        router.back();
      }
    } catch (err) {
      const d = describeApiError(err);
      setError(translate(lang, d.key));
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async () => {
    if (!agent) return;
    setArchiving(true);
    try {
      await getApiClient().updateAgent(agent.id, { archived: !agent.archived });
      await useData.getState().refreshAgents();
      useData.getState().toast(t(agent.archived ? 'agentRestored' : 'agentArchivedToast'), 'success');
      router.back();
    } catch (err) {
      const d = describeApiError(err);
      useData.getState().toast(translate(lang, d.key), 'error');
    } finally {
      setArchiving(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Identity */}
      <SectionTitle>{t('formIdentity')}</SectionTitle>
      <Card style={{ marginBottom: spacing.lg }}>
        <Field
          label={t('formName')}
          value={name}
          onChangeText={(value) => {
            setName(value);
            setFieldError((e) => ({ ...e, name: undefined }));
          }}
          placeholder={t('formNamePlaceholder')}
          error={fieldError.name ?? null}
          maxLength={80}
        />
        <Field
          label={t('formDescription')}
          value={description}
          onChangeText={setDescription}
          placeholder={t('formDescriptionPlaceholder')}
          maxLength={300}
        />

        <Text size={13} weight="semi" color={palette.textMuted} style={{ marginBottom: 6 }}>
          {t('formEmoji')}
        </Text>
        <View style={styles.emojiGrid}>
          {AGENT_EMOJIS.map((item) => {
            const active = item === emoji;
            return (
              <Pressable
                key={item}
                onPress={() => setEmoji(item)}
                style={[
                  styles.emojiCell,
                  {
                    backgroundColor: active ? palette.accentSoft : palette.surfaceAlt,
                    borderColor: active ? palette.accent : 'transparent',
                  },
                ]}
              >
                <Text size={20} align="center">
                  {item}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text size={13} weight="semi" color={palette.textMuted} style={{ marginTop: spacing.md, marginBottom: 8 }}>
          {t('formColor')}
        </Text>
        <View style={styles.colorRow}>
          {AGENT_COLORS.map((item) => {
            const active = item.toLowerCase() === color.toLowerCase();
            return (
              <Pressable
                key={item}
                onPress={() => setColor(item)}
                style={[
                  styles.colorDot,
                  { backgroundColor: item, borderColor: active ? palette.text : 'transparent' },
                ]}
              >
                {active ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
              </Pressable>
            );
          })}
        </View>
      </Card>

      {/* Instructions */}
      <SectionTitle>{t('formInstructions')}</SectionTitle>
      <Card style={{ marginBottom: spacing.lg }}>
        <Field
          value={instructions}
          onChangeText={setInstructions}
          placeholder={t('formInstructionsPlaceholder')}
          hint={`${t('formInstructionsHint')} (${isolate(`${instructions.length}/20000`)})`}
          multiline
          maxLength={20000}
          inputStyle={{ minHeight: 130, lineHeight: 23 }}
          containerStyle={{ marginBottom: 0 }}
        />
      </Card>

      {/* Model & behavior */}
      <SectionTitle>{t('formModelSection')}</SectionTitle>
      <Card padded={false} style={{ marginBottom: spacing.lg }}>
        <View style={styles.providerRow}>
          <View style={[styles.providerIcon, { backgroundColor: palette.accentSoft }]}>
            <Ionicons name="sparkles-outline" size={18} color={palette.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text size={14} weight="semi">
              {`${t('formProvider')}: ${l('OpenCode')}`}
            </Text>
            <Text size={12} color={palette.textMuted} style={{ marginTop: 2 }}>
              {t('formProviderOpenCodeDesc')}
            </Text>
          </View>
          {modelsLoading ? <Spinner size="small" /> : null}
        </View>
        {models && !models.available ? (
          <View style={[styles.warnBox, { backgroundColor: palette.warningSoft, borderColor: palette.warning }]}>
            <Ionicons name="warning-outline" size={15} color={palette.warning} />
            <Text size={12} color={palette.warning} style={{ flex: 1, lineHeight: 19 }}>
              {t('formProviderUnavailable', { error: models.error ?? modelsError ?? 'unknown' })}
            </Text>
          </View>
        ) : modelsError && !models ? (
          <View style={[styles.warnBox, { backgroundColor: palette.warningSoft, borderColor: palette.warning }]}>
            <Ionicons name="warning-outline" size={15} color={palette.warning} />
            <Text
              size={12}
              color={palette.warning}
              style={[styles.rawError, autoTextStyle(modelsError, lang === 'fa' ? 'rtl' : 'ltr')]}
            >
              {modelsError}
            </Text>
          </View>
        ) : null}
        <ListRow
          icon="cube-outline"
          title={t('formModel')}
          subtitle={isolate(modelName(model))}
          onPress={() => setModelSheet(true)}
          last
        />
        {modelsLoading && !models ? (
          <View style={styles.loadingRow}>
            <Spinner size="small" />
            <Text size={12} color={palette.textMuted}>
              {t('formModelLoading')}
            </Text>
          </View>
        ) : null}
      </Card>

      <Card style={{ marginBottom: spacing.lg, gap: spacing.md }}>
        <View>
          <Text size={13.5} weight="semi" style={{ marginBottom: 6 }}>
            {t('formEffort')}
          </Text>
          <View style={styles.wrapRow}>
            {effortOptions.map((option) => {
              const active = option === effort;
              return (
                <Pressable
                  key={option}
                  onPress={() => setEffort(option)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: active ? palette.accentSoft : palette.surfaceAlt,
                      borderColor: active ? palette.accentBorder : palette.border,
                    },
                  ]}
                >
                  <Text size={13} weight={active ? 'semi' : 'regular'} color={active ? palette.accent : palette.textMuted}>
                    {effortLabel(option)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View>
          <Text size={13.5} weight="semi" style={{ marginBottom: 6 }}>
            {t('formMode')}
          </Text>
          <Segmented
            options={[
              { value: 'default', label: t('formEffortDefault') },
              { value: 'build', label: t('formModeBuild') },
              { value: 'plan', label: t('formModePlan') },
            ]}
            value={agentMode}
            onChange={setAgentMode}
          />
          <Text size={12} color={palette.textMuted} style={{ marginTop: 6, lineHeight: 19 }}>
            {agentMode === 'plan' ? t('formModePlanDesc') : t('formModeBuildDesc')}
          </Text>
        </View>
      </Card>

      {/* Safety */}
      <SectionTitle>{t('formSafetySection')}</SectionTitle>
      <Card style={{ marginBottom: spacing.lg }}>
        <Text size={13.5} weight="semi" style={{ marginBottom: 6 }}>
          {t('formApproval')}
        </Text>
        <Segmented<ApprovalMode>
          options={[
            { value: 'ask', label: t('formApprovalAsk') },
            { value: 'auto', label: t('formApprovalAuto') },
          ]}
          value={approvalMode}
          onChange={setApprovalMode}
        />
        <Text size={12} color={palette.textMuted} style={{ marginTop: spacing.sm, lineHeight: 19 }}>
          {t(approvalMode === 'ask' ? 'formApprovalAskDesc' : 'formApprovalAutoDesc')}
        </Text>
      </Card>

      {/* Workspace & pin */}
      <SectionTitle>{t('formAdvanced')}</SectionTitle>
      <Card style={{ marginBottom: spacing.lg }}>
        {mode === 'new' ? (
          <Field
            label={t('formWorkspace')}
            value={workspaceName}
            onChangeText={(value) => {
              setWorkspaceName(value);
              setFieldError((e) => ({ ...e, workspace: undefined }));
            }}
            placeholder={t('formWorkspacePlaceholder')}
            hint={t('formWorkspaceHint')}
            error={fieldError.workspace ?? null}
            autoCapitalize="none"
            autoCorrect={false}
            inputStyle={{ fontFamily: monoFont, writingDirection: 'ltr', textAlign: 'left' }}
          />
        ) : (
          <View style={{ marginBottom: spacing.sm }}>
            <Text size={13} weight="semi" color={palette.textMuted} style={{ marginBottom: 4 }}>
              {t('formWorkspaceReadonly')}
            </Text>
            <Text
              size={12.5}
              color={palette.textMuted}
              selectable
              style={{ fontFamily: monoFont, writingDirection: 'ltr', textAlign: 'left' }}
            >
              {agent?.workspace ?? '—'}
            </Text>
          </View>
        )}
        <View style={{ height: 1, backgroundColor: palette.border, marginVertical: spacing.xs }} />
        <SwitchRow label={t('formPin')} value={pinned} onValueChange={setPinned} />
      </Card>

      {error ? (
        <View style={[styles.errorBox, { backgroundColor: palette.dangerSoft, borderColor: palette.danger }]}>
          <Ionicons name="alert-circle" size={17} color={palette.danger} />
          <Text size={13} color={palette.danger} style={{ flex: 1, lineHeight: 20 }}>
            {error}
          </Text>
        </View>
      ) : null}

      <Button
        title={
          saving
            ? t(mode === 'new' ? 'formCreating' : 'saving')
            : t(mode === 'new' ? 'formCreate' : 'formSave')
        }
        icon={mode === 'new' ? 'add-circle-outline' : 'checkmark-outline'}
        size="lg"
        fullWidth
        loading={saving}
        onPress={() => void save()}
      />

      {mode === 'edit' && agent ? (
        <Button
          title={agent.archived ? t('formUnarchive') : t('formArchive')}
          icon={agent.archived ? 'refresh-circle-outline' : 'archive-outline'}
          variant="secondary"
          fullWidth
          loading={archiving}
          onPress={() => void toggleArchive()}
          style={{ marginTop: spacing.sm }}
        />
      ) : null}

      <Sheet
        visible={modelSheet}
        onClose={() => setModelSheet(false)}
        title={t('formModel')}
        scroll
      >
        <Field
          value={modelQuery}
          onChangeText={setModelQuery}
          placeholder={t('search')}
          containerStyle={{ marginBottom: spacing.sm }}
        />
        <Pressable
          onPress={() => {
            setModel(null);
            setModelSheet(false);
          }}
          style={[styles.modelRow, { borderBottomColor: palette.border }]}
        >
          <View style={{ flex: 1 }}>
            <Text size={14} weight="medium">
              {t('formModelDefault')}
            </Text>
            {models?.defaultModel ? (
              <Text
                size={11.5}
                color={palette.textFaint}
                style={{ fontFamily: monoFont, writingDirection: 'ltr', textAlign: 'left' }}
              >
                {models.defaultModel}
              </Text>
            ) : null}
          </View>
          {model === null ? <Ionicons name="checkmark-circle" size={19} color={palette.accent} /> : null}
        </Pressable>
        {(models?.models ?? []).length === 0 && !modelsLoading ? (
          <Text size={13} color={palette.textMuted} style={{ paddingVertical: spacing.lg, lineHeight: 21 }}>
            {t('formModelNone')}
          </Text>
        ) : null}
        {filteredModels.map((option) => {
          const active = option.value === model;
          return (
            <Pressable
              key={option.value}
              onPress={() => {
                setModel(option.value);
                setModelSheet(false);
              }}
              style={[styles.modelRow, { borderBottomColor: palette.border }]}
            >
              <View style={{ flex: 1 }}>
                <Text
                  size={14}
                  weight="medium"
                  numberOfLines={1}
                  style={autoTextStyle(option.name, lang === 'fa' ? 'rtl' : 'ltr')}
                >
                  {option.name}
                </Text>
                <Text
                  size={11}
                  color={palette.textFaint}
                  numberOfLines={1}
                  align="left"
                  style={{ fontFamily: monoFont, writingDirection: 'ltr', textAlign: 'left' }}
                >
                  {option.value}
                </Text>
              </View>
              {active ? <Ionicons name="checkmark-circle" size={19} color={palette.accent} /> : null}
            </Pressable>
          );
        })}
        <Button
          title={t('formModelRefresh')}
          icon="refresh-outline"
          variant="secondary"
          size="sm"
          loading={modelsLoading}
          onPress={() => void loadModels()}
          style={{ marginTop: spacing.md, alignSelf: 'center' }}
        />
      </Sheet>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  rawError: { flex: 1, lineHeight: 19 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  emojiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.xs },
  emojiCell: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  colorDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  providerIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  modelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
