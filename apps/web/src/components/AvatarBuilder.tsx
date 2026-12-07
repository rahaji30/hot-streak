// Phone avatar builder: the character stays in view at the top; one feature per step
// underneath, swipe left/right (or Back/Next) between steps.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CLASSIC, cleanAvatar, randomAvatar, toClassic, type AvatarParams } from '@hs/protocol';
import { Button, Caricature, Chip } from '@hs/ui';
import { transformSelfie } from '../lib/selfie';
import { store } from '../lib/socket';

const { accessory: ACCESSORIES, brows: BROWS, eyes: EYES, faceShape: FACE_SHAPES, facialHair: FACIAL_HAIR, glasses: GLASSES, hairStyle: HAIR_STYLES, mouth: MOUTHS, nose: NOSES } = CLASSIC;
const LAST_KEY = 'hs:lastAvatar';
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

export function AvatarBuilder({ name, initial, onSave, saving }: { name: string; initial?: AvatarParams | null; onSave: (a: AvatarParams) => void; saving?: boolean }) {
  const [a, setA] = useState<AvatarParams>(() => toClassic(cleanAvatar(initial) ?? cleanAvatar(store.get(LAST_KEY)) ?? { ...randomAvatar(Math.random, name), exaggerate: 0.45 }));
  const [note, setNote] = useState<string | null>(null);
  const [league, setLeague] = useState<(typeof LEAGUES)[number]>(initial?.jersey.league && initial.jersey.league !== 'NONE' ? initial.jersey.league : 'NFL');
  const fileRef = useRef<HTMLInputElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(initial ? 1 : 0);
  // The one "Extras" slot drives the hat the chibi wears.
  const set = <K extends keyof AvatarParams>(k: K, v: AvatarParams[K]) => setA((x) => ({ ...x, [k]: v, ...(k === 'accessory' ? { headwear: v as AvatarParams['headwear'] } : {}) }));
  const save = (x: AvatarParams) => {
    store.set(LAST_KEY, x);
    onSave(x);
  };

  const chips = <T extends string>(list: readonly T[], value: T, key: keyof AvatarParams) => (
    <div className="step__opts">
      {list.map((v) => (
        <Chip key={v} selected={value === v} onClick={() => set(key, v as never)}>
          {label(v)}
        </Chip>
      ))}
    </div>
  );
  const swatches = (list: string[], value: string, key: 'skin' | 'hair') => (
    <div className="step__opts step__opts--swatches">
      {list.map((c) => <button key={c} className={`swatch${value === c ? ' is-on' : ''}`} style={{ background: c }} onClick={() => set(key, c)} aria-label={`${key} ${c}`} aria-pressed={value === c} />)}
      <label className="swatch swatch--custom" style={{ background: value }} aria-label={`Custom ${key} color`}>
        <input type="color" value={value} onChange={(e) => set(key, e.target.value)} />
      </label>
    </div>
  );

  const onPhoto = async (file?: File | null) => {
    if (!file) return;
    setNote('Reading your colors…');
    try {
      const { patch } = await transformSelfie(file);
      setA((x) => toClassic({ ...x, ...patch, hairStyle: patch.hairStyle ?? (x.hairStyle === 'bald' ? 'short' : x.hairStyle) }));
      setNote('Got your colors. The photo is already deleted; only the cartoon is kept.');
    } catch {
      setNote("Couldn't read that photo. Pick your colors in the next steps.");
    }
    if (fileRef.current) fileRef.current.value = '';
    go(1);
  };

  const steps: { title: string; body: ReactNode }[] = [
    {
      title: 'Start with a selfie',
      body: (
        <div className="step__selfie">
          <p>We'll match your skin and hair colors. The photo stays on your phone and is deleted right away.</p>
          <input ref={fileRef} type="file" accept="image/*" capture="user" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
          <Button block onClick={() => fileRef.current?.click()}>Take a selfie</Button>
          <Button block variant="secondary" onClick={() => go(1)}>Skip, I'll build it myself</Button>
        </div>
      ),
    },
    { title: 'Skin', body: swatches(SKIN_SWATCHES, a.skin, 'skin') },
    { title: 'Hair color', body: swatches(HAIR_SWATCHES, a.hair, 'hair') },
    { title: 'Hairstyle', body: chips(HAIR_STYLES, a.hairStyle, 'hairStyle') },
    { title: 'Face shape', body: chips(FACE_SHAPES, a.faceShape, 'faceShape') },
    { title: 'Eyes', body: chips(EYES, a.eyes, 'eyes') },
    { title: 'Eyebrows', body: chips(BROWS, a.brows, 'brows') },
    { title: 'Nose', body: chips(NOSES, a.nose, 'nose') },
    { title: 'Mouth', body: chips(MOUTHS, a.mouth, 'mouth') },
    { title: 'Glasses', body: chips(GLASSES, a.glasses, 'glasses') },
    { title: 'Facial hair', body: chips(FACIAL_HAIR, a.facialHair, 'facialHair') },
    { title: 'Extras', body: chips(ACCESSORIES, a.accessory, 'accessory') },
    {
      title: 'Caricature level',
      body: (
        <div className="step__range">
          <input type="range" min={0} max={1} step={0.05} value={a.exaggerate} onChange={(e) => set('exaggerate', Number(e.target.value))} aria-label="Caricature level" />
          <div className="step__rangelabels"><span>Subtle</span><span>Big head energy</span></div>
        </div>
      ),
    },
    {
      title: 'Your jersey',
      body: (
        <div className="step__jersey">
          <div className="seg" role="tablist" aria-label="League">
            {LEAGUES.map((l) => (
              <button key={l} role="tab" aria-selected={league === l} className={league === l ? 'is-on' : ''} onClick={() => setLeague(l)}>
                {l}
              </button>
            ))}
            <button
              role="tab"
              aria-selected={a.jersey.league === 'NONE'}
              className={a.jersey.league === 'NONE' ? 'is-none' : ''}
              onClick={() => set('jersey', { ...a.jersey, league: 'NONE', abbr: name.slice(0, 3).toUpperCase() })}
            >
              No team
            </button>
          </div>
          <div className="teams teams--jersey" role="listbox" aria-label={`${league} teams`}>
            {TEAMS[league].map(([abbr, city, primary, secondary]) => {
              const on = a.jersey.league === league && a.jersey.abbr === abbr;
              return (
                <button key={abbr} role="option" aria-selected={on} className={`team${on ? ' is-on' : ''}`} style={{ background: primary, color: secondary }} onClick={() => set('jersey', { ...a.jersey, league, abbr, primary, secondary })}>
                  <b>{abbr}</b>
                  <small>{city}</small>
                </button>
              );
            })}
          </div>
          <div className="step__number">
            <span className="step__numlabel">Number</span>
            <Button variant="secondary" size="sm" onClick={() => set('jersey', { ...a.jersey, number: Math.max(0, a.jersey.number - 1) })} aria-label="Lower number">−</Button>
            <input
              className="hs-input"
              inputMode="numeric"
              value={a.jersey.number || ''}
              placeholder="0–99"
              aria-label="Jersey number"
              onChange={(e) => set('jersey', { ...a.jersey, number: Math.min(99, Math.max(0, Number(e.target.value.replace(/\D/g, '')) || 0)) })}
            />
            <Button variant="secondary" size="sm" onClick={() => set('jersey', { ...a.jersey, number: Math.min(99, a.jersey.number + 1) })} aria-label="Higher number">+</Button>
          </div>
        </div>
      ),
    },
  ];
  const last = steps.length - 1;

  // While a Back/Next slide is animating, scroll events must not pull the step back.
  const target = useRef<number | null>(null);
  const targetTimer = useRef<ReturnType<typeof setTimeout>>();
  const stepRef = useRef(step);
  stepRef.current = step;

  function go(i: number) {
    const rail = railRef.current;
    const n = Math.max(0, Math.min(last, i));
    target.current = n;
    clearTimeout(targetTimer.current);
    targetTimer.current = setTimeout(() => (target.current = null), 900);
    setStep(n);
    rail?.scrollTo({ left: n * rail.clientWidth, behavior: 'smooth' });
  }
  const next = () => go((target.current ?? stepRef.current) + 1);
  const back = () => go((target.current ?? stepRef.current) - 1);

  // Keep the step index in sync when the user swipes.
  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    if (initial) rail.scrollLeft = rail.clientWidth; // start on the first edit step
    let t: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const idx = Math.round(rail.scrollLeft / Math.max(1, rail.clientWidth));
        if (target.current !== null) {
          if (idx === target.current) target.current = null; // slide finished
          return;
        }
        setStep(idx);
      }, 80);
    };
    rail.addEventListener('scroll', onScroll, { passive: true });
    return () => rail.removeEventListener('scroll', onScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={`builder2${step === last ? ' is-jersey' : ''}`}>
      <div className="builder2__stage">
        <div className="builder2__portrait"><Caricature a={a} title={`${name}'s racer`} /></div>
        <Button variant="ghost" size="sm" className="builder2__surprise" onClick={() => setA((x) => ({ ...randomAvatar(), jersey: x.jersey, skin: x.skin, hair: x.hair }))}>
          Surprise me
        </Button>
      </div>
      {note && <p className="builder2__note" role="status">{note}</p>}
      <div className="builder2__head">
        <b>{steps[step].title}</b>
        <span>{step + 1} of {steps.length}</span>
      </div>
      <div className="builder2__dots" role="tablist" aria-label="Steps">
        {steps.map((s, i) => (
          <button key={s.title} role="tab" aria-selected={i === step} aria-label={s.title} className={i === step ? 'is-on' : i < step ? 'is-done' : ''} onClick={() => go(i)} />
        ))}
      </div>
      <div className="builder2__rail" ref={railRef}>
        {steps.map((s, i) => (
          <section key={s.title} className="builder2__step" aria-label={s.title} aria-hidden={i !== step}>
            {s.body}
          </section>
        ))}
      </div>
      <div className="builder2__nav">
        <Button variant="secondary" disabled={step === 0} onClick={back}>Back</Button>
        {step < last ? (
          <Button onClick={next}>Next</Button>
        ) : (
          <Button loading={saving} onClick={() => save(a)}>Save my racer</Button>
        )}
      </div>
      {step < last && step > 0 && (
        <button className="builder2__done" onClick={() => save(a)}>I'm happy, save it</button>
      )}
    </div>
  );
}
