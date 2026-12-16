import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { Screen } from '../../../src/components/Screen';
import { Header } from '../../../src/components/Header';
import { AgentForm } from '../../../src/components/AgentForm';
import { EmptyState, Spinner } from '../../../src/components/ui';
import { useData } from '../../../src/store/data';
import { useSettings } from '../../../src/store/settings';
import { translate } from '../../../src/lib/i18n';

export default function EditAgentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const agentId = typeof id === 'string' ? id : '';
  const router = useRouter();
  const lang = useSettings((s) => s.language);
  const agentsLoaded = useData((s) => s.agentsLoaded);
  const agent = useData((s) => s.agents.find((a) => a.id === agentId));

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={translate(lang, 'formEditTitle')} onBack={() => router.back()} border />
      {agent ? (
        <AgentForm mode="edit" agent={agent} />
      ) : !agentsLoaded ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Spinner size="large" />
        </View>
      ) : (
        <EmptyState icon="help-circle-outline" title={translate(lang, 'errNotFound')} />
      )}
    </Screen>
  );
}
