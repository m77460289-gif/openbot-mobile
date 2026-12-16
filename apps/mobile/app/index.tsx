import { Redirect } from 'expo-router';
import { useSession } from '../src/store/session';

export default function Index() {
  const bootstrapped = useSession((s) => s.bootstrapped);
  const connection = useSession((s) => s.connection);

  if (!bootstrapped) return null;
  return <Redirect href={connection ? '/(tabs)/agents' : '/onboarding'} />;
}
