import { useId } from "react";

// The carton is drawn in local coordinates so its face, arms and feet can
// respond independently without moving the landscape or the contact shadow.
export function Carton({ mood }: { mood: number }) {
  const id = useId();
  const cheerful = [1, 2, 5].includes(mood);
  const worried = mood === 4;
  const sleeping = mood === 6;
  const thinking = mood === 3;
  const tilt = [5, -9, 7, -10, 2, 8, -8][mood] ?? 0;
  const blue = "url(#" + id + "-blue)";
  const ink = "#112e56";
  return (
    <g
      stroke={ink}
      strokeWidth="3.7"
      strokeLinejoin="round"
      strokeLinecap="round"
      fill="none"
    >
      <defs>
        <linearGradient id={id + "-pack"} x2=".24" y2="1">
          <stop stopColor="#ffffff" />
          <stop offset=".62" stopColor="#fffdf3" />
          <stop offset="1" stopColor="#ffe8ca" />
        </linearGradient>
        <linearGradient id={id + "-blue"} x2=".22" y2="1">
          <stop stopColor="#80cfff" />
          <stop offset=".3" stopColor="#438fff" />
          <stop offset="1" stopColor="#2654c8" />
        </linearGradient>
        <linearGradient id={id + "-side"} x2="1" y2=".3">
          <stop stopColor="#c2e8ff" />
          <stop offset="1" stopColor="#799ce9" />
        </linearGradient>
      </defs>
      <g stroke="none" fill="#192f5b">
        <ellipse cx="9" cy="94" rx="82" ry="11" opacity=".14" />
        <ellipse cx="7" cy="94" rx="55" ry="6" opacity=".22" />
      </g>
      <g
        transform={
          "translate(0 " + (cheerful ? -9 : 0) + ") rotate(" + tilt + ")"
        }
      >
        <g strokeWidth="6.8">
          <path
            d={
              cheerful
                ? "M-28 68v24h-13 M25 67l12 15 9-5"
                : "M-28 67v26h-13 M25 67v23h11"
            }
          />
          <path
            d={
              worried
                ? "M-53 20q-25 -5 -24 27 M53 20q24 -4 23 25"
                : cheerful
                  ? "M-51 26q-27 4 -34 -29 M54 25q26 2 32 -33"
                  : sleeping
                    ? "M-49 14q-35 22 3 35 M51 10q30 10 3 30"
                    : "M-54 21q-20 8 -33 -14 M54 18q25 1 25 -27"
            }
          />
        </g>
        <g className="carton-body">
          <path d="M-59 -32h86l5 106 -86 -3z" fill={"url(#" + id + "-pack)"} />
          <path
            d="M-54 69l-2 -34Q-28 32 -21 50T8 71"
            fill={blue}
            stroke="none"
          />
          <path
            d="M27 -32l34 -6 3 100 -32 12z"
            fill={"url(#" + id + "-side)"}
          />
          <path
            d="M39 -24l1 33m7-35 1 22"
            stroke="#f8faff"
            strokeWidth="2"
            opacity=".67"
          />
          <path d="M-59 -32l17 -34 75 -5 -6 39z" fill={blue} />
          <path d="M27 -32L9 -69l24 -2 28 33z" fill="#fffdf6" />
          <path d="M27 -32l6 -39" strokeWidth="3" />
          <path d="M-42 -66l-1 -14 76 -5v14z" fill={blue} />
          <path
            d="M-37 -76l64 -4 M-51 -38l12 -23 44 -3"
            stroke="#fff"
            opacity=".67"
            strokeWidth="2.3"
          />
          <g transform="translate(-14 7)">
            <g stroke="none" fill="#ff9482" opacity=".76">
              <ellipse cx="-24" cy="16" rx="8" ry="4" />
              <ellipse cx="24" cy="16" rx="8" ry="4" />
            </g>
            <g strokeWidth="5">
              {cheerful || sleeping ? (
                <path
                  d={
                    sleeping
                      ? "M-28 3q8 11 15 0 M13 3q8 11 15 0"
                      : "M-28 7q7 -16 15 0 M13 7q7 -16 15 0"
                  }
                />
              ) : (
                <g className="carton-eyes">
                  <path d="M-19 1v6 M19 1v6" />
                  <path
                    stroke="white"
                    strokeWidth="1.7"
                    d="M-20 1v.4 M18 1v.4"
                  />
                </g>
              )}
              {worried && (
                <path
                  d="M-27 -6l11 -6 M14 -12l11 6 M-7 21q6 -10 14 0"
                  strokeWidth="3.5"
                />
              )}
              {thinking && (
                <path d="M-26 -8l11 -4 M-4 14h8" strokeWidth="3.5" />
              )}
              {sleeping && <circle cy="17" r="3" strokeWidth="3" />}
              {cheerful && (
                <path
                  d="M-10 12h20Q1 35 -10 12"
                  fill="#ff9670"
                  strokeWidth="3.4"
                />
              )}
              {mood === 0 && <path d="M-7 12q7 9 14 0" strokeWidth="4" />}
            </g>
          </g>
          {thinking && <path d="M80 0Q91 47 10 32" strokeWidth="7" />}
          {worried && (
            <path
              d="M78 -68q-29 40 0 40t0 -40"
              fill="#51beff"
              strokeWidth="3"
            />
          )}
          {mood === 1 && (
            <path
              d="M-80 -59c-17 -23 -47 1 0 30 47 -30 16 -53 0 -30"
              fill="#fa6372"
              stroke="#fff"
              strokeWidth="3"
            />
          )}
          {mood === 2 &&
            [-78, 74].map((x) => (
              <g key={x} transform={"translate(" + x + " -45)"}>
                <circle r="18" stroke="#a85719" fill="#ffb632" />
                <circle r="13" stroke="#ffe59a" strokeWidth="2" />
                <path
                  d="M-4 9v-17h6a6 6 0 0 1 0 11h-9m0 4h10"
                  stroke="#884316"
                  strokeWidth="2.6"
                />
              </g>
            ))}
          {mood === 5 && (
            <path
              d="M-35 -82l-10 -25 24 11 12 -23 14 19 21 -14 -5 28z"
              fill="#ffd04d"
            />
          )}
          {thinking && (
            <path
              d="M66 -66c0 -21 31 -21 31 -3 0 13 -17 11 -17 24m0 12v1"
              stroke="#3567da"
              strokeWidth="7"
            />
          )}
          {sleeping && (
            <path
              d="M44 -67h17L44 -49h17 M68 -98h22l-22 23h22"
              strokeWidth="5"
              stroke="#dee7ff"
            />
          )}
        </g>
      </g>
    </g>
  );
}
