// Phone avatar builder: selfie (optional) → tweak face → pick a jersey.
import { useRef, useState, type ReactNode } from 'react';
import {
  ACCESSORIES, BROWS, EYES, FACE_SHAPES, FACIAL_HAIR, GLASSES, HAIR_STYLES, MOUTHS, NOSES,
  randomAvatar, type AvatarParams,
} from '@hs/protocol';
import { Button, Caricature, Chip, Heading, Text } from '@hs/ui';
import { sampleSelfie } from '../lib/selfie';
import { LEAGUES, TEAMS } from '../lib/teams';

const SKIN_SWATCHES = ['#f6d3b3', '#eab98f', '#d29a6c', '#b77b4f', '#8d5a36', '#5e3a22', '#3f2716'];
const HAIR_SWATCHES = ['#1b1410', '#3b2417', '#6b4423', '#a36b32', '#d8b26a', '#e9e0cf', '#8a8a8a', '#b5332a', '#3b6fd8', '#d63aa0'];

const LABELS: Record<string, string> = {
  short: 'Short', buzz: 'Buzz', curly: 'Curly', long: 'Long', bun: 'Bun', spiky: 'Spiky', afro: 'Afro', bald: 'Bald',
  round: 'Round', oval: 'Oval', square: 'Square', dots: 'Dots', happy: 'Happy', wide: 'Wide', sleepy: 'Sleepy',
  flat: 'Flat', raised: 'Raised', angry: 'Fierce', grin: 'Grin', smile: 'Smile', smirk: 'Smirk', open: 'Shouting',
  button: 'Button', none: 'None', stache: 'Mustache', beard: 'Beard', goatee: 'Goatee', shades: 'Shades', cap: 'Cap', headband: 'Headband', crown: 'Crown',
};
const label = (v: string) => LABELS[v] ?? v;

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="builder__row">
      <span className="builder__label">{title}</span>
      <div className="builder__opts">{children}</div>
    </div>
  );
}

export function AvatarBuilder({ name, initial, onSave, saving }: { name: string; initial?: AvatarParams | null; onSave: (a: AvatarParams) => void; saving?: boolean }) {
  const [a, setA] = useState<AvatarParams>(() => initial ?? { ...randomAvatar(Math.random, name), exaggerate: 0.45 });
  const [step, setStep] = useState<'photo' | 'face' | 'jersey'>(initial ? 'face' : 'photo');
  const [note, setNote] = useState<string | null>(null);
  const [league, setLeague] = useState<(typeof LEAGUES)[number]>(initial?.jersey.league && initial.jersey.league !== 'NONE' ? initial.jersey.league : 'NFL');
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof AvatarParams>(k: K, v: AvatarParams[K]) => setA((x) => ({ ...x, [k]: v }));

  const onPhoto = async (file?: File | null) => {
    if (!file) return;
    setNote('Reading your colors…');
    try {
      const { skin, hair, bald } = await sampleSelfie(file);
      setA((x) => ({ ...x, skin, hair, hairStyle: bald ? 'bald' : x.hairStyle === 'bald' ? 'short' : x.hairStyle }));
      setNote('Got your colors. The photo is already deleted; only the cartoon is kept.');
    } catch {
      setNote("Couldn't read that photo. Pick your colors below instead.");
    }
    if (fileRef.current) fileRef.current.value = '';
    setStep('face');
  };

  const chips = <T extends string>(list: readonly T[], value: T, key: keyof AvatarParams) =>
    list.map((v) => (
      <Chip key={v} selected={value === v} onClick={() => set(key, v as never)}>
        {label(v)}
      </Chip>
    ));

  return (
    <div className="builder">
      <div className="builder__preview">
        <div className="builder__portrait">
          <Caricature a={a} title={`${name}'s avatar`} />
        </div>
        <Button variant="secondary" size="sm" onClick={() => setA((x) => ({ ...randomAvatar(), jersey: x.jersey, skin: x.skin }))}>
          Surprise me
        </Button>
      </div>

      {note && <p className="builder__note" role="status">{note}</p>}

      {step === 'photo' && (
        <div className="stack">
          <Heading level={2} size="title">Make your racer</Heading>
          <Text tone="secondary">Take a selfie and we'll match your skin and hair colors. The photo never leaves your phone and is deleted right away.</Text>
          <input ref={fileRef} type="file" accept="image/*" capture="user" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
          <Button block onClick={() => fileRef.current?.click()}>Take a selfie</Button>
          <Button block variant="secondary" onClick={() => setStep('face')}>Skip, I'll build it myself</Button>
        </div>
      )}

      {step === 'face' && (
        <div className="stack">
          <Row title="Skin">
            {SKIN_SWATCHES.map((c) => <button key={c} className={`swatch${a.skin === c ? ' is-on' : ''}`} style={{ background: c }} onClick={() => set('skin', c)} aria-label={`Skin ${c}`} />)}
            <label className="swatch swatch--custom" style={{ background: a.skin }} aria-label="Custom skin color">
              <input type="color" value={a.skin} onChange={(e) => set('skin', e.target.value)} />
            </label>
          </Row>
          <Row title="Hair color">
            {HAIR_SWATCHES.map((c) => <button key={c} className={`swatch${a.hair === c ? ' is-on' : ''}`} style={{ background: c }} onClick={() => set('hair', c)} aria-label={`Hair ${c}`} />)}
            <label className="swatch swatch--custom" style={{ background: a.hair }} aria-label="Custom hair color">
              <input type="color" value={a.hair} onChange={(e) => set('hair', e.target.value)} />
            </label>
          </Row>
          <Row title="Hair">{chips(HAIR_STYLES, a.hairStyle, 'hairStyle')}</Row>
          <Row title="Face">{chips(FACE_SHAPES, a.faceShape, 'faceShape')}</Row>
          <Row title="Eyes">{chips(EYES, a.eyes, 'eyes')}</Row>
          <Row title="Brows">{chips(BROWS, a.brows, 'brows')}</Row>
          <Row title="Nose">{chips(NOSES, a.nose, 'nose')}</Row>
          <Row title="Mouth">{chips(MOUTHS, a.mouth, 'mouth')}</Row>
          <Row title="Glasses">{chips(GLASSES, a.glasses, 'glasses')}</Row>
          <Row title="Facial hair">{chips(FACIAL_HAIR, a.facialHair, 'facialHair')}</Row>
          <Row title="Extras">{chips(ACCESSORIES, a.accessory, 'accessory')}</Row>
          <label className="builder__row">
            <span className="builder__label">Caricature level</span>
            <input type="range" min={0} max={1} step={0.05} value={a.exaggerate} onChange={(e) => set('exaggerate', Number(e.target.value))} className="builder__range" />
          </label>
          <div className="row">
            <Button variant="secondary" onClick={() => setStep('photo')}>Retake selfie</Button>
            <Button onClick={() => setStep('jersey')}>Next: your jersey</Button>
          </div>
        </div>
      )}

      {step === 'jersey' && (
        <div className="stack">
          <Row title="League">
            {LEAGUES.map((l) => <Chip key={l} selected={league === l} onClick={() => setLeague(l)}>{l}</Chip>)}
            <Chip selected={a.jersey.league === 'NONE'} onClick={() => set('jersey', { ...a.jersey, league: 'NONE', abbr: name.slice(0, 3).toUpperCase() })}>No team</Chip>
          </Row>
          <div className="teams" role="listbox" aria-label={`${league} teams`}>
            {TEAMS[league].map(([abbr, city, primary, secondary]) => {
              const on = a.jersey.league === league && a.jersey.abbr === abbr;
              return (
                <button
                  key={abbr}
                  role="option"
                  aria-selected={on}
                  className={`team${on ? ' is-on' : ''}`}
                  style={{ background: primary, color: secondary }}
                  onClick={() => set('jersey', { ...a.jersey, league, abbr, primary, secondary })}
                >
                  <b>{abbr}</b>
                  <small>{city}</small>
                </button>
              );
            })}
          </div>
          <label className="builder__row">
            <span className="builder__label">Number</span>
            <input
              className="hs-input builder__number"
              inputMode="numeric"
              value={a.jersey.number || ''}
              placeholder="0–99"
              onChange={(e) => set('jersey', { ...a.jersey, number: Math.min(99, Math.max(0, Number(e.target.value.replace(/\D/g, '')) || 0)) })}
            />
          </label>
          <div className="row">
            <Button variant="secondary" onClick={() => setStep('face')}>Back</Button>
            <Button loading={saving} onClick={() => onSave(a)}>Save my racer</Button>
          </div>
        </div>
      )}
    </div>
  );
}
