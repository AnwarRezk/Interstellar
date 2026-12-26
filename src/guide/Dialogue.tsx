import type { InputManager } from "../input/InputManager";
import { roles, type Line, type Speaker } from "./cast";
import type { Hint } from "./Coach";

/** One key, button or mouse, drawn the way it looks under the hand. */
export function KeyCap({ caps }: { caps: string[] }) {
  return (
    <span className="caps">
      {caps.map((cap) =>
        cap === "Mouse" ? (
          <svg key={cap} className="mouse" viewBox="0 0 28 38" role="img" aria-label="Mouse">
            <rect x="2" y="2" width="24" height="34" rx="12" fill="none" stroke="currentColor" strokeWidth="2.5" />
            <path d="M14 9v7" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
        ) : (
          <kbd key={cap}>{cap}</kbd>
        )
      )}
    </span>
  );
}

export function HintView({ hint, input }: { hint: Hint; input: InputManager }) {
  return (
    <p className="hint" key={hint.control}>
      <KeyCap caps={input.caps(hint.control)} />
      {hint.verb}
      {hint.also ? (
        <>
          <KeyCap caps={input.caps(hint.also.control)} />
          {hint.also.verb}
        </>
      ) : null}
    </p>
  );
}

function Portrait({ speaker }: { speaker: Speaker }) {
  return (
    <svg className="portrait" viewBox="0 0 96 96" aria-hidden="true">
      {speaker === "Ultron" ? (
        <>
          <rect width="96" height="96" fill="#17383b" />
          <circle cx="50" cy="45" r="31" fill="#23595a" />
          {/* A godwit: the wading bird the ship is named after. */}
          <path d="M96 96H30c2-14 8-22 17-27 5-3 5-9 3-14-3-9 2-20 13-22 12-2 21 7 21 19 0 9-3 14 0 22 2 6 6 10 12 13z" fill="#cfe6d8" />
          <path d="M96 96H52c3-9 9-14 17-17 6-2 9-7 9-13 2 9 7 15 18 18z" fill="#8dbba9" />
          <path d="M52 46C36 46 20 43 5 34c15 13 31 18 47 19z" fill="#ff9a4d" />
          <circle cx="63" cy="46" r="4.2" fill="#10282a" />
          <circle cx="64.4" cy="44.6" r="1.4" fill="#fff" />
        </>
      ) : speaker === "Okafor" ? (
        <>
          <rect width="96" height="96" fill="#5b2c1e" />
          <rect x="60" width="36" height="96" fill="#8a4727" />
          <path d="M10 96c2-17 14-24 38-24s36 7 38 24z" fill="#23303d" />
          <path d="M39 60h18v14c-4 6-14 6-18 0z" fill="#5f3623" />
          <ellipse cx="48" cy="43" rx="18" ry="23" fill="#7d4a30" />
          <path d="M54 21c9 3 12 12 12 22s-5 20-14 23c5-9 7-31 2-45z" fill="#a2653f" />
          <path d="M28 41c-3-19 7-29 20-29s24 10 20 29c-2-9-7-15-13-17-9 3-20 5-27 17z" fill="#1c1412" />
          <path d="M37 41h8M52 41h8" stroke="#1c1412" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M42 55c4 3 9 3 13 0" stroke="#3f2015" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M27 44C24 12 72 12 69 44" stroke="#d9d3c7" strokeWidth="3.5" fill="none" />
          <rect x="23" y="39" width="8" height="15" rx="4" fill="#ffb35c" />
          <path d="M27 53c1 9 8 12 15 11" stroke="#d9d3c7" strokeWidth="2.4" fill="none" />
        </>
      ) : speaker === "Abara" ? (
        <>
          <rect width="96" height="96" fill="#8f979b" />
          <path d="M0 96V60l20-24 16 18 22-34 38 44v32z" fill="#dfe3e4" />
          <path d="M58 20l38 44v32H70z" fill="#b9c0c3" />
          <path d="M10 96c2-15 14-21 38-21s36 6 38 21z" fill="#e9ebea" />
          <path d="M31 76c4-8 30-8 34 0-6 8-28 8-34 0z" fill="#c2571d" />
          <ellipse cx="48" cy="49" rx="17" ry="22" fill="#7a4a33" />
          <path d="M53 28c8 3 12 11 12 21s-5 19-13 22c4-9 6-30 1-43z" fill="#955f43" />
          <path d="M29 46c-3-16 6-26 19-26s22 10 19 26c-3-8-9-12-19-12s-16 4-19 12z" fill="#2a2320" />
          <path d="M37 46h7M52 46h7" stroke="#2a2320" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M42 60c4 2.5 8 2.5 12 0" stroke="#43241a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </>
      ) : speaker === "You" ? (
        <>
          <rect width="96" height="96" fill="#2a3843" />
          <path d="M6 96c3-16 16-22 42-22s39 6 42 22z" fill="#c9c2b2" />
          <rect x="18" y="12" width="60" height="64" rx="28" fill="#e6dfcf" />
          <rect x="25" y="26" width="46" height="36" rx="17" fill="#16212b" />
          <path d="M31 47c2-11 8-16 18-17" stroke="#ff9a4d" strokeWidth="4" strokeLinecap="round" fill="none" />
          <circle cx="61" cy="52" r="3" fill="#7fc3d8" />
        </>
      ) : speaker === "Someone" ? (
        <>
          {/* Nobody knows their face yet: a hill at night, a mast, and one lit window. */}
          <rect width="96" height="96" fill="#1d2440" />
          <circle cx="22" cy="20" r="1.8" fill="#e8e2d0" />
          <circle cx="46" cy="30" r="1.3" fill="#e8e2d0" />
          <circle cx="80" cy="16" r="1.5" fill="#e8e2d0" />
          <path d="M0 78c18-12 40-17 60-12 14 3 26 5 36 3v27H0z" fill="#0d1120" />
          <path d="M66 68V26M58 66l8-40 8 40M60 50h12" stroke="#46507a" strokeWidth="2.6" fill="none" strokeLinecap="round" />
          <circle cx="66" cy="24" r="3.4" fill="#ff9a4d" />
          <path d="M20 72V56l12-9 12 9v14z" fill="#2c3560" />
          <rect x="28" y="57" width="8" height="8" fill="#ffc76e" />
        </>
      ) : (
        <>
          <rect width="96" height="96" fill="#3b3a33" />
          <rect x="16" y="16" width="64" height="64" rx="6" fill="#59574c" />
          <path d="M28 32h40M28 43h40M28 54h40" stroke="#23221d" strokeWidth="5" strokeLinecap="round" />
          <circle cx="31" cy="68" r="4" fill="#ff9a3c" />
        </>
      )}
    </svg>
  );
}

/** The voice in your ear. It carries the story and the guidance, so nothing else has to stay on screen. */
export function Dialogue({ line }: { line: Line }) {
  const words = line.text.split(" ");
  return (
    <section className={`dialogue from-${line.speaker.toLowerCase().replace(" ", "-")}`} key={line.text} aria-live="polite">
      <Portrait speaker={line.speaker} />
      <div>
        <p className="who">
          <b>{line.speaker}</b>
          <i className="voice" aria-hidden="true" style={{ animationDuration: "0.5s", animationIterationCount: Math.ceil(words.length / 1.6) }} />
          <span>{roles[line.speaker]}</span>
        </p>
        <p className="said" aria-label={line.text}>
          {words.map((word, index) => (
            <span key={index} aria-hidden="true" style={{ animationDelay: `${0.15 + index * 0.075}s` }}>
              {word}{" "}
            </span>
          ))}
        </p>
      </div>
    </section>
  );
}
