import { useId } from "react";
import { Carton } from "./Carton";

export function weather(date: string, hour: number) {
  return {
    season: date ? Math.floor((+date.slice(5, 7) % 12) / 3) : 0,
    time: hour < 6 || hour >= 22 ? 3 : hour < 10 ? 0 : hour < 18 ? 1 : 2,
  };
}

type Scene = {
  season: number;
  time: number;
  mood?: number;
  className?: string;
};

// Keep each instance self-contained, including the seven gallery previews.
export function Landscape({ season, time, mood, className }: Scene) {
  const id = useId();
  const snow = season === 0;
  const night = time === 3;
  const sunY = [90, 52, 119, 51][time];
  const [sky, haze, mountains, water] = [
    ["#ffceb9", "#fff5d5", "#b5a2bd", "#93bacd"],
    ["#7fcaff", "#fff5d8", "#8eabd6", "#67b6da"],
    ["#bf91d6", "#ffcf98", "#8979ae", "#ba91b1"],
    ["#13264c", "#5061a1", "#364578", "#253a72"],
  ][time];
  const [forest, ground, light, leaf] = night
    ? ["#162b54", "#304c76", "#486696", "#456499"]
    : [
        ["#316296", "#c2def6", "#fcffff", "#6097c7"],
        ["#216765", "#85c995", "#cdea8d", "#f998b0"],
        ["#125764", "#39a591", "#91d269", "#53be83"],
        ["#7b4150", "#d77942", "#ffcd73", "#e95532"],
      ][season];
  const ref = (key: string) => "url(#" + id + key + ")";
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 360 280"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={id + "sky"} x2="0" y2="1">
          <stop stopColor={sky} />
          <stop offset=".62" stopColor={haze} />
        </linearGradient>
        <linearGradient id={id + "land"} x2=".28" y2="1">
          <stop stopColor={light} />
          <stop offset="1" stopColor={ground} />
        </linearGradient>
        <radialGradient id={id + "glow"}>
          <stop stopColor="#fff7c0" stopOpacity=".85" />
          <stop offset="1" stopColor="#fff7c0" stopOpacity="0" />
        </radialGradient>
        <g id={id + "tree"}>
          <path d="M-2 0v-30h4V0" fill={forest} />
          {snow ? (
            <>
              <path
                d="M0 -75l15 33 -6 -2 12 23 -9 -2 13 16 -26 -2 -22 3 12 -21 -7 2 11 -22 -5 1z"
                fill={forest}
              />
              <path
                d="M0 -75l10 23 -8 -2 -4 5 -8 -3z M-9 -42l15 4 -8 3 -12 2z M8 -30l9 6 -4 -1 -4 2z M-15 -20l16 3 -19 4z"
                fill={light}
              />
            </>
          ) : (
            <>
              <path
                d="M-13 -21Q-31 -28 -19 -45Q-22 -63 -7 -65Q11 -84 19 -57Q32 -46 21 -34Q22 -14 -13 -21"
                fill={leaf}
              />
              <path
                d="M-18 -26q33 -13 26 -41Q32 -57 21 -34Q21 -14 -18 -26"
                fill={forest}
                opacity=".35"
              />
              <path
                d="M0 0v-46m1 18 12 -14m-13 9 -10 -10"
                fill="none"
                stroke={forest}
                strokeWidth="3"
              />
            </>
          )}
        </g>
        <path
          id={id + "cloud"}
          d="M0 0q1 -9 18 -9 12 -23 31 -8 11 -3 15 8 15 0 18 9z"
        />
      </defs>
      <path d="M0 0h360v280H0z" fill={ref("sky")} />
      <g transform={"translate(295 " + sunY + ")"}>
        <circle r="82" fill={ref("glow")} opacity={night ? 0.34 : 0.95} />
        {night ? (
          <path d="M6 -26A27 27 0 1 0 26 10Q-6 14 6 -26" fill="#fff3c1" />
        ) : (
          <circle r="27" fill="#fff5bb" stroke="#fff9de" strokeWidth="3" />
        )}
      </g>
      <g fill="#fff" opacity={night ? 0.14 : 0.74} className="clouds">
        <use href={"#" + id + "cloud"} x="24" y="46" />
        <use href={"#" + id + "cloud"} x="276" y="93" />
        <use
          href={"#" + id + "cloud"}
          transform="translate(113 81) scale(.5)"
        />
      </g>
      <path
        fill={mountains}
        opacity=".55"
        d="M0 103l35 16 34 -30 47 43 21 -15 43 13 26 -23 36 24 33 -38 22 17 30 -39 48 52v60H0z"
      />
      <path
        fill={light}
        opacity=".9"
        d="M43 112l26 -23 26 24 -22 -10 -2 9 -7 -11zM306 98l21 -27 25 27 -21 -12 -3 8 -6 -9z"
      />
      <path
        fill={mountains}
        d="M0 135l30 -9 42 17 46 -20 35 23 39 -6 33 12 49 -20 14 6 54 -31 18 3v77H0z"
      />
      <path
        d="M0 157Q60 139 142 175T360 127V194H0Z"
        fill={forest}
        opacity=".5"
      />
      <path d="M0 176h360v83H0z" fill={water} />
      <path
        d="M5 178h90m-29 5h56m-88 3h12m37 5h54m118 -7h61m-41 4h12"
        stroke={haze}
        strokeWidth="2"
        opacity=".8"
      />
      <g transform="translate(83 171)">
        <path
          d="M0 0v-21l15 -10 14 10V0z"
          fill={night ? "#463857" : "#b95d40"}
        />
        <path
          d="M-4 -18l19 -15 18 15"
          fill="none"
          stroke={snow ? light : forest}
          strokeWidth="5"
        />
        <path fill="#ffe698" d="M7 -14h5v7H7zm11 0h5v7h-5z" />
        <path
          d="M21 -27q-4 -10 3 -16t-5 -14"
          fill="none"
          stroke="#fff"
          strokeWidth="4"
          opacity=".4"
        />
      </g>
      {[
        [-4, 181, 1.3],
        [36, 174, 0.7],
        [60, 175, 0.83],
        [128, 174, 0.48],
        [142, 177, 0.62],
        [276, 171, 0.72],
        [302, 178, 0.99],
        [342, 182, 1.55],
      ].map(([x, y, k]) => (
        <use
          key={x}
          href={"#" + id + "tree"}
          transform={"translate(" + x + " " + y + ") scale(" + k + ")"}
        />
      ))}
      <path d="M360 167Q290 171 211 212T0 202V280H360" fill={ground} />
      <path d="M0 257Q125 179 280 204T360 197V280H0" fill={ref("land")} />
      <path
        d="M360 230q-68 5 -107 50h107M0 210q58 15 102 70H0"
        fill={forest}
        opacity=".35"
      />
      <g fill={light}>
        <path d="M63 253l-7 -9 12 6 8 -9 -5 13zM306 222l-4 -8 8 4 9 -9 -7 13z" />
        {Array.from({ length: 16 }, (_, i) => (
          <ellipse
            key={i}
            cx={(i * 61) % 359}
            cy={230 + ((i * 19) % 48)}
            rx={2 + (i % 4)}
            ry="1.6"
          />
        ))}
      </g>
      <use href={"#" + id + "tree"} transform="translate(360 253) scale(1.7)" />
      {mood != null && (
        <g transform="translate(205 143) scale(.89)">
          <Carton mood={mood} />
        </g>
      )}
      {(snow || night) && (
        <g className="flakes" fill="white">
          {Array.from({ length: 32 }, (_, i) => {
            const x = (i * 113) % 360,
              y = (i * 67) % 252;
            return x > 134 && x < 269 && y > 55 && y < 226 ? null : (
              <circle
                key={i}
                cx={x}
                cy={y}
                r={(i % 3) + 0.75}
                opacity={i % 2 ? 0.86 : 0.5}
              />
            );
          })}
        </g>
      )}
      {!night && (
        <path
          d="M86 69q7 0 11 6 3 -7 11 -8m-38 17q5 0 8 4 2 -5 7 -6"
          fill="none"
          stroke={forest}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
