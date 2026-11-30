import { Button, Heading, Text } from '@hs/ui';
import { useDevice } from '../lib/device';
import { Wordmark } from './Host';

export function Home() {
  const { navigate } = useDevice();
  return (
    <main className="phone">
      <Wordmark small />
      <div className="phone__body">
        <Heading level={1} size="hero">Race night</Heading>
        <Text tone="secondary">Open this on the TV or laptop to host. Everyone else joins from their phone.</Text>
        <Button block onClick={() => navigate('/host')}>
          Host on this screen
        </Button>
        <Button block variant="secondary" onClick={() => navigate('/play')}>
          Join from my phone
        </Button>
      </div>
    </main>
  );
}
