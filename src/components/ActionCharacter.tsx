import { useEffect, useState } from 'react';
import PlayingCard from './PlayingCard';

const roles = ['Duke', 'Assassin', 'Captain', 'Ambassador', 'Contessa'] as const;
type ActionRole = typeof roles[number];

// Roles with generated Kling AI 24fps clips; remaining roles use v2 key-art + SVG VFX.
const VIDEO_ROLES: ReadonlySet<ActionRole> = new Set(['Duke', 'Assassin', 'Captain']);

function isActionRole(role: string): role is ActionRole {
  return (roles as readonly string[]).includes(role);
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

const ROLE_VFX_COLOR: Record<ActionRole, string> = {
  Duke: '#D2AA68',
  Assassin: '#E4493F',
  Captain: '#5EC4BA',
  Ambassador: '#C5A6D4',
  Contessa: '#D9A7C7',
};

function RoleVfxLayer({ role }: { role: ActionRole }) {
  const accent = ROLE_VFX_COLOR[role];
  if (role === 'Assassin') {
    return (
      <svg className="action-vfx-svg action-vfx-assassin" viewBox="0 0 240 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="coup-slash" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor={accent} stopOpacity="0" />
            <stop offset="45%" stopColor={accent} stopOpacity="0.95" />
            <stop offset="52%" stopColor="#FFF6EC" stopOpacity="1" />
            <stop offset="62%" stopColor={accent} stopOpacity="0.85" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path className="vfx-slash-trail" d="M -24 282 Q 112 184 264 62 L 246 86 Q 116 196 -8 296 Z" fill="url(#coup-slash)" />
        <path className="vfx-slash-core" d="M -18 286 Q 114 188 260 66" fill="none" stroke="#FFF9EE" strokeWidth="3.2" strokeLinecap="round" />
        <g className="vfx-sparks">
          <circle cx="88" cy="212" r="2.6" fill="#FFD38E" />
          <circle cx="122" cy="182" r="2" fill="#FFF9EE" />
          <circle cx="152" cy="148" r="2.8" fill="#F06A5B" />
          <circle cx="176" cy="118" r="2.2" fill="#FFD38E" />
          <circle cx="104" cy="166" r="1.8" fill="#F06A5B" />
          <circle cx="192" cy="164" r="2" fill="#FFF9EE" />
        </g>
      </svg>
    );
  }
  if (role === 'Duke') {
    return (
      <svg className="action-vfx-svg action-vfx-duke" viewBox="0 0 240 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <radialGradient id="coup-duke-glow" cx="56%" cy="56%" r="54%">
            <stop offset="0%" stopColor="#FFE7B3" stopOpacity="0.48" />
            <stop offset="50%" stopColor="#3E918A" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#102735" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle className="vfx-aura-ring" cx="134" cy="204" r="98" fill="url(#coup-duke-glow)" />
        <g className="vfx-rays" stroke="#F0CC83" strokeWidth="1.4" strokeLinecap="round" opacity="0.62">
          <line x1="20" y1="88" x2="54" y2="112" />
          <line x1="222" y1="84" x2="188" y2="110" />
          <line x1="14" y1="184" x2="48" y2="184" />
          <line x1="228" y1="176" x2="192" y2="180" />
          <line x1="36" y1="264" x2="66" y2="246" />
          <line x1="212" y1="258" x2="182" y2="242" />
        </g>
        <g className="vfx-coins" fill="#E9C274" stroke="#8C6220" strokeWidth="1.2">
          <ellipse cx="44" cy="216" rx="7" ry="4.5" transform="rotate(-24 44 216)" />
          <ellipse cx="64" cy="252" rx="6" ry="4" transform="rotate(18 64 252)" />
          <ellipse cx="188" cy="214" rx="7.5" ry="4.8" transform="rotate(28 188 214)" />
          <ellipse cx="176" cy="258" rx="6" ry="3.8" transform="rotate(-16 176 258)" />
          <ellipse cx="96" cy="284" rx="5.5" ry="3.6" transform="rotate(12 96 284)" />
          <ellipse cx="152" cy="286" rx="6.2" ry="4" transform="rotate(-22 152 286)" />
        </g>
      </svg>
    );
  }
  if (role === 'Captain') {
    return (
      <svg className="action-vfx-svg action-vfx-captain" viewBox="0 0 240 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <circle className="vfx-compass-ring" cx="98" cy="186" r="36" fill="none" stroke="#8EE4DB" strokeWidth="2.2" />
        <circle className="vfx-compass-ring vfx-compass-ring-2" cx="98" cy="186" r="64" fill="none" stroke="#D2AA68" strokeWidth="1.4" strokeDasharray="7 6" />
        <g className="vfx-speed-lines" stroke="#D8F6F2" strokeWidth="1.6" strokeLinecap="round" opacity="0.62">
          <line x1="12" y1="68" x2="48" y2="98" />
          <line x1="230" y1="66" x2="192" y2="98" />
          <line x1="6" y1="224" x2="46" y2="214" />
          <line x1="234" y1="230" x2="188" y2="214" />
          <line x1="42" y1="302" x2="72" y2="266" />
          <line x1="202" y1="304" x2="170" y2="268" />
        </g>
      </svg>
    );
  }
  if (role === 'Ambassador') {
    return (
      <svg className="action-vfx-svg action-vfx-ambassador" viewBox="0 0 240 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <ellipse className="vfx-seal-orbit" cx="120" cy="182" rx="96" ry="126" fill="none" stroke="#DFC5EC" strokeWidth="1.8" strokeDasharray="16 10" transform="rotate(-18 120 182)" />
        <ellipse className="vfx-seal-orbit vfx-seal-orbit-2" cx="120" cy="182" rx="78" ry="112" fill="none" stroke="#E8C985" strokeWidth="1.2" transform="rotate(14 120 182)" />
        <g className="vfx-card-glints" fill="#FFF9EE">
          <polygon points="50,118 53,128 63,131 53,134 50,144 47,134 37,131 47,128" opacity="0.88" />
          <polygon points="194,108 197,116 205,119 197,122 194,130 191,122 183,119 191,116" opacity="0.8" />
          <polygon points="178,244 181,252 189,255 181,258 178,266 175,258 167,255 175,252" opacity="0.85" />
        </g>
      </svg>
    );
  }
  return (
    <svg className="action-vfx-svg action-vfx-contessa" viewBox="0 0 240 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="coup-contessa-flare" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFF8EA" stopOpacity="0.95" />
          <stop offset="38%" stopColor="#FFB88A" stopOpacity="0.6" />
          <stop offset="100%" stopColor="#E4493F" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path className="vfx-shield-arc" d="M 30 232 A 96 96 0 0 1 138 92" fill="none" stroke="#F0D098" strokeWidth="2.8" strokeLinecap="round" />
      <path className="vfx-shield-arc vfx-shield-arc-2" d="M 16 242 A 114 114 0 0 1 148 74" fill="none" stroke="#D1A6DF" strokeWidth="1.6" strokeLinecap="round" />
      <g className="vfx-deflect-sparks" stroke="#FFE0A6" strokeWidth="2.1" strokeLinecap="round">
        <line x1="54" y1="126" x2="20" y2="96" />
        <line x1="58" y1="130" x2="16" y2="128" />
        <line x1="64" y1="136" x2="34" y2="164" />
        <line x1="66" y1="120" x2="52" y2="82" />
      </g>
      <circle className="vfx-deflect-flash" cx="62" cy="128" r="24" fill="url(#coup-contessa-flare)" />
    </svg>
  );
}

/** Presentation of a public claim only. Never reads a player's cards. */
export default function ActionCharacter({ role, animate, blocking }: {
  role: string; animate: boolean; blocking: boolean;
}) {
  const [loadedSrc, setLoadedSrc] = useState('');
  const [videoFailedSrc, setVideoFailedSrc] = useState('');
  const reducedMotion = usePrefersReducedMotion();
  const validRole = isActionRole(role);
  const slug = validRole ? role.toLowerCase() : '';
  const artSrc = validRole ? `/assets/secret-council/action-${slug}-v2.webp` : '';
  const videoSrc = validRole && VIDEO_ROLES.has(role) ? `/assets/secret-council/action-${slug}-v3.mp4` : '';
  const loaded = Boolean(artSrc) && loadedSrc === artSrc;

  useEffect(() => {
    if (!artSrc) return;
    let active = true;
    const image = new Image();
    image.onload = () => { if (active) setLoadedSrc(artSrc); };
    image.onerror = () => { if (active) setLoadedSrc(''); };
    image.src = artSrc;
    return () => { active = false; };
  }, [artSrc]);

  if (!validRole) return null;
  const useVideo = Boolean(videoSrc) && animate && !reducedMotion && videoFailedSrc !== videoSrc;
  const playing = animate && loaded && !useVideo && !reducedMotion;

  return (
    <figure
      className={`action-character${playing ? ' action-character-playing' : ''}${useVideo ? ' action-character-video-active' : ''}`}
      data-role={role}
      data-animated={(playing || useVideo) && loaded}
      data-media={useVideo ? 'video' : loaded ? 'image' : 'fallback'}
      data-blocking={blocking}
    >
      <div className="action-character-stage" aria-hidden="true">
        {useVideo ? (
          <>
            <video
              key={videoSrc}
              className="action-character-video"
              src={videoSrc}
              poster={artSrc}
              autoPlay
              muted
              playsInline
              preload="auto"
              onError={() => setVideoFailedSrc(videoSrc)}
            />
            <div className="action-character-scrim" />
          </>
        ) : loaded ? (
          <>
            <img className={`action-character-art${playing ? ' action-character-art-playing' : ''}`} src={artSrc} alt="" draggable={false} />
            <div className="action-character-scrim" />
            {playing && (
              <div className="action-character-vfx">
                <span className="action-vfx-flash" />
                <span className="action-vfx-sweep" />
                <RoleVfxLayer role={role} />
              </div>
            )}
          </>
        ) : (
          <PlayingCard role={role} className="action-character-fallback" />
        )}
      </div>
      <figcaption>
        <span className="action-character-kicker">{blocking ? 'บล็อกด้วย' : 'อ้างบทบาท'}</span>
        <strong>{role}</strong>
        <span className="action-character-caption">{blocking ? 'บทบาทที่อ้างเพื่อบล็อก' : 'บทบาทที่อ้างเพื่อใช้แอคชั่น'}</span>
      </figcaption>
    </figure>
  );
}
