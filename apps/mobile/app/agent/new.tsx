import { useRouter } from 'expo-router';
import { Screen } from '../../src/components/Screen';
import { Header } from '../../src/components/Header';
import { AgentForm } from '../../src/components/AgentForm';
import { useSettings } from '../../src/store/settings';
import { translate } from '../../src/lib/i18n';

export default function NewAgentScreen() {
  const router = useRouter();
  const lang = useSettings((s) => s.language);
  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={translate(lang, 'formNewTitle')} onBack={() => router.back()} border />
      <AgentForm mode="new" />
    </Screen>
  );
}
