// Character studio (phone-first). The character stays big and animated at the top; categories sit in a tab strip;
// every option is a thumbnail that shows that option on *your* character, so you see the change before tapping.
// Randomize, Make me goofy, Reset and Turn around live next to the preview. The sports jersey editor is unchanged in
// behaviour: same leagues, same teams, same "No team", same number control. It is just one tab now.
import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BROWS, BUILDS, EXTRAS, EYE_COLORS, EYES, FACE_SHAPES, FACIAL_HAIR, GLASSES, GOOFY, HAIR_COLORS, HAIR_STYLES, HEADWEAR,
  LEGS, MAX_EXTRAS, MOUTHS, NOSES, OUTFIT_COLORS, OUTFITS, PERSONALITIES, SHOES, SKIN_TONES,
  cleanAvatar, goofyAvatar, randomAvatar, type AvatarParams,
} from '@hs/protocol';
import { Button, Chibi, PERSONALITY_FACE } from '@hs/ui';
import { selfieUploads, transformSelfie } from '../lib/selfie';
import { store } from '../lib/socket';
import { LEAGUES, TEAMS } from '../lib/teams';

const LABELS: Record<string, string> = {
  // hair
  short: 'Short', buzz: 'Buzz', curly: 'Curly', long: 'Long', bun: 'Bun', spiky: 'Spiky', afro: 'Afro', bald: 'Bald', braids: 'Braids', messy: 'Messy',
  mullet: 'Mullet', mohawk: 'Mohawk', pigtails: 'Pigtails', bowl: 'Bowl cut', pompadour: 'Pompadour', wild: 'Wild',
  // face
  round: 'Round', oval: 'Oval', square: 'Square', heart: 'Heart', bean: 'Bean',
  dots: 'Dots', happy: 'Happy', wide: 'Wide', sleepy: 'Sleepy', anime: 'Sparkly', lashes: 'Lashes', wink: 'Wink', side: 'Side-eye', tiny: 'Tiny', star: 'Starry', dizzy: 'Dizzy', cry: 'Teary',
  flat: 'Flat', raised: 'Raised', angry: 'Fierce', worried: 'Worried', bushy: 'Bushy', unibrow: 'Unibrow', none: 'None',
  grin: 'Grin', smile: 'Smile', smirk: 'Smirk', open: 'Shouting', tongue: 'Tongue out', teeth: 'Wonky teeth', buck: 'Buck teeth', frown: 'Frown', cat: 'Cat', huge: 'Giant grin', wobbly: 'Wobbly', o: 'Gasp',
  button: 'Button', pointy: 'Pointy', clown: 'Clown',
  stache: 'Mustache', beard: 'Beard', goatee: 'Goatee', stubble: 'Stubble', handlebar: 'Handlebar', chops: 'Sideburns', fake: 'Fake stache',
  shades: 'Shades', monocle: 'Monocle',
  // outfits
  jersey: 'Jersey', hoodie: 'Hoodie', tracksuit: 'Tracksuit', tee: 'T-shirt', suit: 'Suit', overalls: 'Overalls', bigsuit: 'Huge suit', superhero: 'Superhero',
  banana: 'Banana', chicken: 'Chicken', dino: 'Dino onesie', hotdog: 'Hot dog', mascot: 'Mascot suit',
  // headwear
  cap: 'Cap', backcap: 'Backwards cap', beanie: 'Beanie', headband: 'Headband', cowboy: 'Cowboy', crown: 'Crown', viking: 'Viking', wizard: 'Wizard',
  catears: 'Cat ears', bunnyears: 'Bunny ears', cone: 'Traffic cone', tophat: 'Top hat', propeller: 'Propeller', chef: 'Chef', party: 'Party hat',
  // extras
  chain: 'Chain', goldchain: 'Giant gold chain', earrings: 'Earrings', headphones: 'Headphones', backpack: 'Backpack', necklace: 'Pearls', medal: 'Medal',
  whistle: 'Whistle', cape: 'Cape', arms: 'Inflatable arms', plunger: 'Plunger', foamfinger: 'Foam finger', scarf: 'Scarf',
  // body
  slim: 'Slim', regular: 'Regular', normal: 'Normal', sneakers: 'Sneakers', boots: 'Boots', socks: 'Silly socks',
  // personality
  chill: 'Chill', overconfident: 'Overconfident', competitive: 'Competitive', excited: 'Excited', smug: 'Smug', confused: 'Confused', nervous: 'Nervous', hothead: 'Hothead', clueless: 'Clueless',
};
const label = (v: string) => LABELS[v] ?? v;

type Cat = 'selfie' | 'face' | 'eyes' | 'mood' | 'hair' | 'outfit' | 'hats' | 'extras' | 'goofy' | 'looks';
const CATS: { id: Cat; icon: string; name: string }[] = [
  { id: 'selfie', icon: '📸', name: 'Selfie' },
  { id: 'face', icon: '🙂', name: 'Face' },
  { id: 'eyes', icon: '👀', name: 'Eyes' },
  { id: 'mood', icon: '😜', name: 'Expression' },
  { id: 'hair', icon: '💇', name: 'Hair' },
  { id: 'outfit', icon: '👕', name: 'Outfit' },
  { id: 'hats', icon: '🧢', name: 'Hats' },
  { id: 'extras', icon: '🕶️', name: 'Extras' },
  { id: 'goofy', icon: '🤪', name: 'Goofy' },
  { id: 'looks', icon: '💾', name: 'My looks' },
];

const LAST_KEY = 'hs:lastAvatar';
const LOOKS_KEY = 'hs:looks';
const MAX_LOOKS = 4;

function fresh(name: string): AvatarParams {
  const saved = cleanAvatar(store.get(LAST_KEY));
  return saved ?? randomAvatar(Math.random, name);
}

export function AvatarBuilder({ name, initial, onSave, saving }: { name: string; initial?: AvatarParams | null; onSave: (a: AvatarParams) => void; saving?: boolean }) {
  const start = useMemo(() => (initial ? cleanAvatar(initial)! : fresh(name)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [a, setA] = useState<AvatarParams>(start);
  const [cat, setCat] = useState<Cat>(initial ? 'face' : 'selfie');
  const [view, setView] = useState<'front' | 'back'>('front');
  const [note, setNote] = useState<string | null>(null);
  const [looks, setLooks] = useState<AvatarParams[]>(() => (store.get<unknown[]>(LOOKS_KEY) ?? []).map(cleanAvatar).filter((x): x is AvatarParams => !!x));
  const [league, setLeague] = useState<(typeof LEAGUES)[number]>(start.jersey.league !== 'NONE' ? start.jersey.league : 'NFL');
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof AvatarParams>(k: K, v: AvatarParams[K]) => setA((x) => ({ ...x, [k]: v }));
  const patch = (p: Partial<AvatarParams>) => setA((x) => ({ ...x, ...p }));

  const save = () => {
    store.set(LAST_KEY, a);
    onSave(a);
  };

  // ---------- option grids ----------
  /** Thumbnails of `key` = each value, drawn on your own character. */
  function Options<K extends keyof AvatarParams>({ k, list, crop = 'head', apply, wide }: { k: K; list: readonly AvatarParams[K][]; crop?: 'head' | 'full'; apply?: (v: AvatarParams[K]) => Partial<AvatarParams>; wide?: boolean }) {
    return (
      <div className={`studio__grid${wide ? ' studio__grid--wide' : ''}`} role="listbox" aria-label={String(k)}>
        {list.map((v) => {
          const on = a[k] === v;
          const p = apply ? apply(v) : ({ [k]: v } as Partial<AvatarParams>);
          return (
            <button key={String(v)} role="option" aria-selected={on} className={`studio__opt${on ? ' is-on' : ''}`} onClick={() => patch(p)}>
              <span className={`studio__thumb studio__thumb--${crop}`}><Chibi a={{ ...a, ...p }} crop={crop} animate={false} /></span>
              <span className="studio__optlabel">{label(String(v))}</span>
            </button>
          );
        })}
      </div>
    );
  }
  const Swatches = ({ k, list }: { k: 'skin' | 'hair' | 'eyeColor' | 'outfitColor'; list: string[] }) => (
    <div className="studio__swatches">
      {list.map((c) => <button key={c} className={`swatch${a[k] === c ? ' is-on' : ''}`} style={{ background: c }} onClick={() => set(k, c)} aria-label={`${k} ${c}`} aria-pressed={a[k] === c} />)}
      <label className="swatch swatch--custom" style={{ background: a[k] }} aria-label={`Pick any ${k} colour`}>
        <input type="color" value={a[k]} onChange={(e) => set(k, e.target.value)} />
      </label>
    </div>
  );
  const Toggle = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => (
    <button className={`studio__toggle${on ? ' is-on' : ''}`} aria-pressed={on} onClick={onClick}>{children}</button>
  );
  const Section = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => (
    <section className="studio__section">
      <h3 className="studio__h">{title}{hint && <span>{hint}</span>}</h3>
      {children}
    </section>
  );
  const Slider = ({ value, min, max, step, onChange, left, right, aria }: { value: number; min: number; max: number; step: number; onChange: (n: number) => void; left: string; right: string; aria: string }) => (
    <div className="step__range">
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={aria} />
      <div className="step__rangelabels"><span>{left}</span><span>{right}</span></div>
    </div>
  );

  const toggleExtra = (x: AvatarParams['extras'][number]) =>
    setA((v) => {
      const has = v.extras.includes(x);
      if (has) return { ...v, extras: v.extras.filter((e) => e !== x) };
      if (v.extras.length >= MAX_EXTRAS) {
        setNote(`Up to ${MAX_EXTRAS} extras at once. Tap one you're wearing to take it off.`);
        return v;
      }
      return { ...v, extras: [...v.extras, x] };
    });

  // ---------- selfie ----------
  const onPhoto = async (file?: File | null) => {
    if (!file) return;
    setNote('Turning you into a racer…');
    try {
      const { patch: p, found } = await transformSelfie(file);
      patch(p);
      setNote(`Matched your ${found.join(', ')}. ${selfieUploads ? '' : 'The photo is already deleted. '}Tweak anything you like.`);
      setCat('face');
    } catch {
      setNote("Couldn't read that photo. Build it by hand, or try another.");
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  // ---------- goofy items (each fills one slot; tap again to undo) ----------
  const goofyItems: { key: string; label: string; on: boolean; toggle: () => void; preview: Partial<AvatarParams> }[] = [
    ...GOOFY.outfit.map((v) => ({ key: `o-${v}`, label: label(v), on: a.outfit === v, preview: { outfit: v }, toggle: () => set('outfit', a.outfit === v ? 'jersey' : v) })),
    ...GOOFY.headwear.map((v) => ({ key: `h-${v}`, label: label(v), on: a.headwear === v, preview: { headwear: v }, toggle: () => set('headwear', a.headwear === v ? 'none' : v) })),
    ...(['arms', 'plunger', 'goldchain', 'foamfinger', 'cape'] as const).map((v) => ({ key: `x-${v}`, label: label(v), on: a.extras.includes(v), preview: { extras: [...new Set([...a.extras, v])].slice(0, MAX_EXTRAS) }, toggle: () => toggleExtra(v) })),
    ...GOOFY.glasses.map((v) => ({ key: `g-${v}`, label: v === 'tiny' ? 'Tiny shades' : v === 'huge' ? 'Huge glasses' : label(v), on: a.glasses === v, preview: { glasses: v }, toggle: () => set('glasses', a.glasses === v ? 'none' : v) })),
    { key: 'shoes', label: 'Huge shoes', on: a.shoes === 'huge', preview: { shoes: 'huge' as const }, toggle: () => set('shoes', a.shoes === 'huge' ? 'sneakers' : 'huge') },
    { key: 'legs', label: 'Tiny legs', on: a.legs === 'tiny', preview: { legs: 'tiny' as const }, toggle: () => set('legs', a.legs === 'tiny' ? 'normal' : 'tiny') },
    { key: 'uni', label: 'Unibrow', on: a.brows === 'unibrow', preview: { brows: 'unibrow' as const }, toggle: () => set('brows', a.brows === 'unibrow' ? 'flat' : 'unibrow') },
    { key: 'teeth', label: 'Wonky teeth', on: a.mouth === 'teeth', preview: { mouth: 'teeth' as const }, toggle: () => set('mouth', a.mouth === 'teeth' ? 'grin' : 'teeth') },
    { key: 'tongue', label: 'Tongue out', on: a.mouth === 'tongue', preview: { mouth: 'tongue' as const }, toggle: () => set('mouth', a.mouth === 'tongue' ? 'grin' : 'tongue') },
    { key: 'fake', label: 'Fake stache', on: a.facialHair === 'fake', preview: { facialHair: 'fake' as const }, toggle: () => set('facialHair', a.facialHair === 'fake' ? 'none' : 'fake') },
    { key: 'clown', label: 'Clown nose', on: a.nose === 'clown', preview: { nose: 'clown' as const }, toggle: () => set('nose', a.nose === 'clown' ? 'button' : 'clown') },
    { key: 'mullet', label: 'Mullet', on: a.hairStyle === 'mullet', preview: { hairStyle: 'mullet' as const }, toggle: () => set('hairStyle', a.hairStyle === 'mullet' ? 'short' : 'mullet') },
    { key: 'cry', label: 'Always crying', on: a.eyes === 'cry', preview: { eyes: 'cry' as const }, toggle: () => set('eyes', a.eyes === 'cry' ? 'anime' : 'cry') },
    { key: 'dizzy', label: 'Permanently confused', on: a.eyes === 'dizzy', preview: { eyes: 'dizzy' as const }, toggle: () => set('eyes', a.eyes === 'dizzy' ? 'anime' : 'dizzy') },
  ];

  // ---------- panels ----------
  const panels: Record<Cat, ReactNode> = {
    selfie: (
      <div className="studio__selfie">
        <p>
          Take a selfie and we'll turn you into a racer: skin tone, hair colour and length, facial hair and face shape.{' '}
          {selfieUploads ? 'Your photo is sent to our avatar service to do this.' : 'It all happens on your phone, and the photo is deleted right away.'}
        </p>
        <input ref={fileRef} type="file" accept="image/*" capture="user" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
        <Button block onClick={() => fileRef.current?.click()}>Take a selfie</Button>
        <Button block variant="secondary" onClick={() => setCat('face')}>Skip, I'll build it myself</Button>
      </div>
    ),
    face: (
      <>
        <Section title="Skin"><Swatches k="skin" list={SKIN_TONES} /></Section>
        <Section title="Face shape"><Options k="faceShape" list={FACE_SHAPES} /></Section>
        <Section title="Cheeks">
          <div className="studio__toggles">
            <Toggle on={a.blush} onClick={() => set('blush', !a.blush)}>Blush</Toggle>
            <Toggle on={a.freckles} onClick={() => set('freckles', !a.freckles)}>Freckles</Toggle>
          </div>
        </Section>
        <Section title="Nose"><Options k="nose" list={NOSES} /></Section>
      </>
    ),
    eyes: (
      <>
        <Section title="Eyes"><Options k="eyes" list={EYES} /></Section>
        <Section title="Eye colour"><Swatches k="eyeColor" list={EYE_COLORS} /></Section>
        <Section title="Eye size"><Slider value={a.eyeSize} min={0} max={1} step={0.05} onChange={(n) => set('eyeSize', n)} left="Beady" right="Huge" aria="Eye size" /></Section>
        <Section title="Eyebrows"><Options k="brows" list={BROWS} /></Section>
        <Section title="Glasses"><Options k="glasses" list={GLASSES} /></Section>
      </>
    ),
    mood: (
      <>
        <Section title="Personality" hint="How they idle and react during races">
          <Options k="personality" list={PERSONALITIES} apply={(v) => ({ personality: v, ...PERSONALITY_FACE[v] })} />
        </Section>
        <Section title="Mouth"><Options k="mouth" list={MOUTHS} /></Section>
        <Section title="Facial hair"><Options k="facialHair" list={FACIAL_HAIR} /></Section>
      </>
    ),
    hair: (
      <>
        <Section title="Hairstyle"><Options k="hairStyle" list={HAIR_STYLES} /></Section>
        <Section title="Hair colour"><Swatches k="hair" list={HAIR_COLORS} /></Section>
      </>
    ),
    outfit: (
      <>
        <Section title="Outfit"><Options k="outfit" list={OUTFITS} crop="full" wide /></Section>
        {a.outfit === 'jersey' ? (
          <Section title="Your jersey">
            <div className="step__jersey studio__jersey">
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
              <Button variant="ghost" size="sm" onClick={() => setView((v) => (v === 'front' ? 'back' : 'front'))}>{view === 'front' ? 'See the back of your jersey' : 'Back to the front'}</Button>
            </div>
          </Section>
        ) : (
          <Section title="Outfit colour"><Swatches k="outfitColor" list={OUTFIT_COLORS} /></Section>
        )}
        <Section title="Shoes"><Options k="shoes" list={SHOES} crop="full" wide /></Section>
      </>
    ),
    hats: <Section title="Headwear"><Options k="headwear" list={HEADWEAR} /></Section>,
    extras: (
      <Section title="Extras" hint={`Wear up to ${MAX_EXTRAS}`}>
        <div className="studio__grid studio__grid--wide" role="listbox" aria-label="Extras" aria-multiselectable="true">
          {EXTRAS.map((x) => {
            const on = a.extras.includes(x);
            return (
              <button key={x} role="option" aria-selected={on} className={`studio__opt${on ? ' is-on' : ''}`} onClick={() => toggleExtra(x)}>
                <span className="studio__thumb studio__thumb--full"><Chibi a={{ ...a, extras: on ? a.extras : [...a.extras, x].slice(-MAX_EXTRAS) }} crop="full" animate={false} /></span>
                <span className="studio__optlabel">{label(x)}</span>
              </button>
            );
          })}
        </div>
      </Section>
    ),
    goofy: (
      <>
        <Section title="Make it ridiculous" hint="Tap to add, tap again to remove">
          <div className="studio__grid studio__grid--wide">
            {goofyItems.map((g) => (
              <button key={g.key} aria-pressed={g.on} className={`studio__opt${g.on ? ' is-on' : ''}`} onClick={g.toggle}>
                <span className="studio__thumb studio__thumb--full"><Chibi a={{ ...a, ...g.preview }} crop="full" animate={false} /></span>
                <span className="studio__optlabel">{g.label}</span>
              </button>
            ))}
          </div>
        </Section>
        <Section title="Head size"><Slider value={a.exaggerate} min={0} max={1.5} step={0.05} onChange={(n) => set('exaggerate', n)} left="Normal chibi" right="Ridiculous" aria="Head size" /></Section>
        <Section title="Legs"><Options k="legs" list={LEGS} crop="full" wide /></Section>
        <Section title="Body"><Options k="build" list={BUILDS} crop="full" wide /></Section>
      </>
    ),
    looks: (
      <Section title="Saved looks" hint={`Keep up to ${MAX_LOOKS} on this phone`}>
        <div className="studio__grid studio__grid--wide">
          {looks.map((l, i) => (
            <div key={i} className="studio__look">
              <button className="studio__opt" onClick={() => setA(l)} aria-label={`Wear look ${i + 1}`}>
                <span className="studio__thumb studio__thumb--full"><Chibi a={l} crop="full" animate={false} /></span>
                <span className="studio__optlabel">Look {i + 1}</span>
              </button>
              <button className="studio__del" onClick={() => { const next = looks.filter((_, k) => k !== i); setLooks(next); store.set(LOOKS_KEY, next); }} aria-label={`Delete look ${i + 1}`}>×</button>
            </div>
          ))}
          {looks.length < MAX_LOOKS && (
            <button className="studio__opt studio__opt--add" onClick={() => { const next = [...looks, a]; setLooks(next); store.set(LOOKS_KEY, next); setNote('Look saved on this phone.'); }}>
              <span className="studio__thumb studio__thumb--full studio__plus">+</span>
              <span className="studio__optlabel">Save this look</span>
            </button>
          )}
        </div>
      </Section>
    ),
  };

  return (
    <div className="studio">
      <div className="studio__stage">
        <div className={`studio__portrait${view === 'back' ? ' is-back' : ''}`} key={view}>
          <Chibi a={a} title={`${name}'s racer`} view={view} name={name} />
        </div>
        <button className="studio__turn" onClick={() => setView((v) => (v === 'front' ? 'back' : 'front'))} aria-label="Turn around">↻</button>
        <div className="studio__actions">
          <button className="studio__act" onClick={() => setA((x) => ({ ...randomAvatar(), jersey: x.jersey }))}><span aria-hidden="true">🎲</span>Randomize</button>
          <button className="studio__act studio__act--goofy" onClick={() => setA((x) => goofyAvatar(x))}><span aria-hidden="true">🤪</span>Make me goofy</button>
          <button className="studio__act" onClick={() => { setA(start); setView('front'); }}><span aria-hidden="true">↺</span>Reset</button>
        </div>
      </div>
      {note && <p className="studio__note" role="status">{note}</p>}
      <nav className="studio__tabs" role="tablist" aria-label="Customize">
        {CATS.map((c) => (
          <button key={c.id} role="tab" aria-selected={cat === c.id} className={cat === c.id ? 'is-on' : ''} onClick={() => setCat(c.id)}>
            <span aria-hidden="true">{c.icon}</span>{c.name}
          </button>
        ))}
      </nav>
      <div className="studio__panel" role="tabpanel" aria-label={CATS.find((c) => c.id === cat)?.name}>
        {panels[cat]}
      </div>
      <div className="studio__save">
        <Button block loading={saving} onClick={save}>Save my racer</Button>
      </div>
    </div>
  );
}
