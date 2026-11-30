// /gallery — every Phase 1 atom and molecule in its states. Stand-in for Storybook until Phase 2.
import { useState, type ReactNode } from 'react';
import type { PublicPlayer } from '@hs/protocol';
import {
  Avatar, Badge, Button, Chip, Divider, EMOTES, Emote, Heading, IconButton, Input, JoinPanel, LobbyGrid,
  PlayerTile, PointValue, QRCode, SafeRiskyToggle, ScoreboardCode, Text, TimerRing,
} from '@hs/ui';

const names = ['Grandma Jo', 'Uncle Ray', 'Mia', 'Dev', 'Aunt Rosa', 'Theo', 'Priya', 'Coach'];
const players: PublicPlayer[] = names.slice(0, 5).map((name, seat) => ({ id: `p${seat}`, name, seat, connected: seat !== 3, awaySince: seat === 3 ? Date.now() : null }));

function Spec({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="gallery__spec">
      <h2 className="gallery__name">{name}</h2>
      <div className="gallery__demo">{children}</div>
    </section>
  );
}

export function Gallery() {
  const [bet, setBet] = useState<'safe' | 'risky'>('safe');
  const [chip, setChip] = useState('Bears');
  return (
    <main className="gallery">
      <Heading level={1} size="hero">Components</Heading>
      <Text tone="secondary">Phase 1 atoms and molecules. Every color, space and type size comes from semantic tokens.</Text>

      <Heading level={2} size="title" className="gallery__group">Atoms</Heading>
      <Spec name="Button">
        <Button>Join game</Button>
        <Button variant="secondary">Change name</Button>
        <Button variant="danger">Remove player</Button>
        <Button variant="ghost">Cancel</Button>
        <Button disabled>Start game</Button>
        <Button loading>Joining</Button>
        <Button size="sm">Small</Button>
      </Spec>
      <Spec name="IconButton">
        <IconButton label="Remove" variant="secondary">✕</IconButton>
      </Spec>
      <Spec name="Heading / Text">
        <div className="stack">
          <Heading level={3} size="hero">Phone hero</Heading>
          <Heading level={3} size="title">Phone title</Heading>
          <Text>Body copy at phone size, set in Atkinson Hyperlegible.</Text>
          <Text tone="secondary">Secondary text</Text>
          <Text tone="muted" size="label">Muted label</Text>
        </div>
      </Spec>
      <Spec name="Badge">
        <Badge tone="online">Room open</Badge>
        <Badge tone="away">Reconnecting…</Badge>
        <Badge tone="locked">Room locked</Badge>
        <Badge tone="live">Live bets open</Badge>
        <Badge tone="win">Won</Badge>
        <Badge tone="loss">Lost</Badge>
        <Badge tone="dq">DQ</Badge>
      </Spec>
      <Spec name="Chip">
        {['Bears', 'Lakers', 'Inter Miami'].map((c) => (
          <Chip key={c} selected={chip === c} onClick={() => setChip(c)}>{c}</Chip>
        ))}
      </Spec>
      <Spec name="Avatar (placeholder until Phase 2 caricatures)">
        {names.map((n, i) => <Avatar key={n} name={n} seat={i} />)}
        <Avatar name="Away" seat={2} away />
      </Spec>
      <Spec name="PointValue">
        <PointValue value={1250} />
        <PointValue value={40} delta />
        <PointValue value={-15} delta />
      </Spec>
      <Spec name="TimerRing">
        <TimerRing seconds={24} total={30} />
        <TimerRing seconds={4} total={30} />
      </Spec>
      <Spec name="Safe / Risky toggle">
        <SafeRiskyToggle value={bet} onChange={setBet} />
      </Spec>
      <Spec name="Input">
        <div className="stack gallery__narrow">
          <Input label="Your name" hint="This is what everyone sees on the TV." defaultValue="Grandma Jo" />
          <Input label="Your name" error="Someone already has that name. Try a nickname!" defaultValue="Mia" />
        </div>
      </Spec>
      <Spec name="QRCode">
        <QRCode value="http://192.168.1.20:3000/play/BXTR" size={160} />
      </Spec>
      <Spec name="Divider">
        <div className="gallery__narrow"><Divider /><Divider label="or" /></div>
      </Spec>
      <Spec name="Emote">
        {EMOTES.map((e) => <Emote key={e} kind={e} onClick={() => {}} />)}
      </Spec>
      <Spec name="ScoreboardCode">
        <ScoreboardCode code="BXTR" size="phone" />
        <ScoreboardCode code="BXTR" size="tv" />
      </Spec>

      <Heading level={2} size="title" className="gallery__group">Molecules</Heading>
      <Spec name="PlayerTile">
        <div className="stack gallery__narrow">
          <PlayerTile player={players[0]} scale="phone" you />
          <PlayerTile player={players[3]} scale="phone" />
          <PlayerTile player={players[1]} scale="tv" onKick={() => {}} />
        </div>
      </Spec>
      <Spec name="JoinPanel">
        <JoinPanel code="BXTR" joinUrl="http://192.168.1.20:3000/play/BXTR" qrSize={220} />
      </Spec>

      <Heading level={2} size="title" className="gallery__group">Organisms</Heading>
      <Spec name="LobbyGrid (TV)">
        <div style={{ width: '100%' }}><LobbyGrid players={players} /></div>
      </Spec>
    </main>
  );
}
