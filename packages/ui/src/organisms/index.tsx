import { useEffect, useRef, useState } from 'react';
import type { PublicPlayer } from '@hs/protocol';
import { EmptySeat, PlayerTile } from '../molecules/index';

/** 8-seat lobby grid. New arrivals get a one-time entrance (the only lobby animation). */
export function LobbyGrid({ players, maxPlayers = 8, onKick, youId, scale = 'tv' }: {
  players: PublicPlayer[];
  maxPlayers?: number;
  onKick?: (p: PublicPlayer) => void;
  youId?: string;
  scale?: 'phone' | 'tv';
}) {
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (seen.current === null) {
      seen.current = new Set(players.map((p) => p.id)); // first render: no entrance for people already here
      return;
    }
    const arrivals = players.filter((p) => !seen.current!.has(p.id)).map((p) => p.id);
    arrivals.forEach((id) => seen.current!.add(id));
    players.length < seen.current.size && (seen.current = new Set(players.map((p) => p.id)));
    if (arrivals.length) {
      setFresh(new Set(arrivals));
      const t = setTimeout(() => setFresh(new Set()), 900);
      return () => clearTimeout(t);
    }
  }, [players]);

  const bySeat = new Map(players.map((p) => [p.seat, p]));
  return (
    <ol className={`hs-lobbygrid hs-lobbygrid--${scale}`} aria-label={`${players.length} of ${maxPlayers} players`}>
      {Array.from({ length: maxPlayers }, (_, seat) => {
        const p = bySeat.get(seat);
        return (
          <li key={p?.id ?? `empty-${seat}`}>
            {p ? <PlayerTile player={p} scale={scale} onKick={onKick} you={p.id === youId} entering={fresh.has(p.id)} /> : <EmptySeat seat={seat} scale={scale} />}
          </li>
        );
      })}
    </ol>
  );
}
