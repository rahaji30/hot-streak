import type { ReactNode } from 'react';
import type { PublicPlayer } from '@hs/protocol';
import { Avatar, Badge, IconButton, QRCode, ScoreboardCode, cx } from '../atoms/index';

// ---------- PlayerTile ----------
export function PlayerTile({ player, scale = 'tv', you, onKick, entering }: {
  player: PublicPlayer;
  scale?: 'phone' | 'tv';
  you?: boolean;
  onKick?: (p: PublicPlayer) => void;
  entering?: boolean;
}) {
  return (
    <div
      className={cx('hs-ptile', `hs-ptile--${scale}`, !player.connected && 'is-away', entering && 'is-entering', you && 'is-you')}
      style={{ ['--seat' as string]: `var(--hs-player-seat-${(player.seat % 8) + 1})` }}
    >
      <span className="hs-ptile__num" aria-label={`Seat ${player.seat + 1}`}>
        {player.seat + 1}
      </span>
      <Avatar name={player.name} seat={player.seat} size={scale === 'tv' ? 72 : 48} away={!player.connected} avatar={player.avatar} />
      <span className="hs-ptile__name">
        {player.name}
        {you && <span className="hs-ptile__you"> (you)</span>}
        {player.isBot && <span className="hs-ptile__you"> (computer)</span>}
      </span>
      {!player.connected && <Badge tone="away">Reconnecting…</Badge>}
      {onKick && (
        <IconButton label={`Remove ${player.name}`} className="hs-ptile__kick" onClick={() => onKick(player)}>
          ✕
        </IconButton>
      )}
    </div>
  );
}

export function EmptySeat({ seat, scale = 'tv' }: { seat: number; scale?: 'phone' | 'tv' }) {
  return (
    <div className={cx('hs-ptile', 'hs-ptile--empty', `hs-ptile--${scale}`)} aria-label={`Seat ${seat + 1} open`}>
      <span className="hs-ptile__num">{seat + 1}</span>
      <span className="hs-ptile__open">Open seat</span>
    </div>
  );
}

// ---------- JoinPanel (QR + code + URL) ----------
export function JoinPanel({ code, joinUrl, locked, footer, qrSize = 360, qrNote }: { code: string; joinUrl: string; locked?: boolean; footer?: ReactNode; qrSize?: number; qrNote?: string }) {
  const display = joinUrl.replace(/^https?:\/\//, '').replace(/\/play\/.*$/, '/play');
  return (
    <section className={cx('hs-join', locked && 'is-locked')} aria-label="How to join">
      <div className="hs-join__qr">
        <QRCode value={joinUrl} size={qrSize} label="Scan with your phone camera to join" />
        {(locked || qrNote) && <span className={qrNote && !locked ? 'hs-join__lockveil hs-join__lockveil--note' : 'hs-join__lockveil'}>{locked ? 'Room locked' : qrNote}</span>}
      </div>
      <div className="hs-join__text">
        <p className="hs-join__lead">Scan with your phone camera to join</p>
        <p className="hs-join__or">or go to <strong>{display}</strong> and type</p>
        <ScoreboardCode code={code} size="xl" />
      </div>
      {footer}
    </section>
  );
}
