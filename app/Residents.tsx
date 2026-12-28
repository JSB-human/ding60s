import { memo } from "react";

export const Resident = memo(function Resident({ id, vip = false }: { id: string; vip?: boolean }) {
  const kind = id === "porter" ? 0 : 1 + (Number(id.slice(1)) % 5);
  const fur = ["#fff9e6", "#ffb450", "#fff4f0", "#c68965", "#ffda58", "#93d89b"][kind];
  return (
    <svg className="resident" viewBox="0 0 54 58" fill={fur} stroke="#342436"
      strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <ellipse cx="27" cy="54" rx="21" ry="3" fill="#513034" stroke="none" opacity=".2" />
      <path d="M15 50v4h8l2-4h4l2 4h8v-4" />
      <path d="M12 49q0-17 15-17t15 17Z" fill={["#ff5742","#71d5b1","#ff8396","#94c3ff","#f58251","#ffd556"][kind]} />
      <path d="M21 41l6 3 6-3v6l-6-3-6 3Z" fill="#fff3b1" strokeWidth="1.6" />
      {kind === 2 && <g><ellipse cx="17" cy="13" rx="6" ry="11"/><ellipse cx="37" cy="13" rx="6" ry="11"/><path d="M17 8v8m20-8v8" stroke="#fb9dad"/></g>}
      {(kind === 3 || kind === 5) && <g><circle cx="13" cy="16" r="8"/><circle cx="41" cy="16" r="8"/></g>}
      {kind === 4 && <path d="M27 17Q9 1 28 10Q40 0 32 16" />}
      {kind < 2 ? <path d="M6 24 7 7l13 7q7-2 14 0L47 7l1 17C59 46-5 46 6 24Z" /> :
        <rect x="5" y="13" width="44" height="27" rx="14"/>}
      <path d="M17 25v3m20-3v3" strokeWidth="4"/>
      <path d="M12 32h3m24 0h3" stroke="#fb8d84" strokeWidth="4"/>
      {kind === 4 ? <ellipse cx="27" cy="30" rx="6" ry="3" fill="#ff8a32" /> :
        <path d="M22 30q3 4 5 0 3 4 5 0" fill="none" strokeWidth="2"/>}
      {kind === 0 && <g transform="rotate(-8 27 12)"><path d="M16 15V5Q27 0 38 5v10Z" fill="#ff513d"/><path d="M16 12h22" stroke="#ffd149"/></g>}
      {vip && <path d="M16 13 13 3l9 4 5-6 5 6 9-4-3 10Z" fill="#ffdd44" />}
    </svg>
  );
});

export const RoomView = memo(function RoomView({floor}: {floor: number}) {
  return <svg className="scenery" viewBox="0 0 140 48" fill="none" stroke="#765653" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
    {floor === 8 || floor === 3 ? <g>
      <rect x="4" y="7" width="42" height="30" fill="#ffcb61"/>
      <path d="M8 11h34v22H8Z" fill="#fef7da"/>
      <circle cx="33" cy="18" r="5" fill="#ff866c"/>
      <path d="M8 31 21 19 31 27 36 23 42 29V33H8Z" fill="#55b9a2"/>
    </g> : floor === 7 || floor === 4 ? <g>
      <rect x="3" y="6" width="43" height="30" rx="2" fill="#fffbed"/>
      <path d="M8 30V18h5v12m4 0V23h5v7m4 0V13h5v17m4 0V10h5v20" fill="#6bc2aa" />
    </g> : floor === 9 ? <g>
      <path d="M0 40h50M3 40V23h44v17m-36 0V23m12 17V23m12 17V23"/>
      <path d="M4 16q1-6 7-6 6-14 15-2 11-2 12 8Z" fill="white"/>
    </g> : <g>
    <rect x="3" y="6" width="44" height="32" rx="3" fill="#92d7ef"/>
    <path d="M4 27q4-8 10-6 6-11 13 0 9-1 11 6" fill="#fffcf4" stroke="none"/>
    <path d="M4 34v-5h9v-4h7v9h9V23h8v5h9v9H4Z" fill="#64b4d5" stroke="none"/>
    <path d="M25 6v31M4 18h43"/><rect x="1" y="36" width="48" height="4" rx="1" fill="#fff0c8"/>
    {floor === 2 ? <path d="M1 4h49v9q-4 6-9 0-4 6-10 0-5 6-10 0-6 6-10 0-5 6-10 0Z" fill="#fa8174"/> :
      <path d="M2 5h46v4H2Z" fill="#fff0c8"/>}
    </g>}
    <path d="M58 35Q41 20 60 26Q54 10 63 10T65 28Q81 14 75 27L65 35Z" fill="#6bc398"/>
    <path d="M55 33h16l-3 12H58Z" fill="#fd9e71"/>
    {floor === 6 || floor === 9 ? <g>
      <path d="M97 37Q69 24 88 12Q79-1 110 8Q135 4 126 21Q141 39 97 37Z" fill="#61bb86"/>
      <path d="M107 37V22m-9-4 9 9 9-10"/><path d="M87 34h40v10H87Z" fill="#ef9862"/>
    </g> : floor === 3 ? <g>
      <path d="M107 23 93 44m14-21 14 21m-14-21v21" strokeWidth="3"/>
      <path d="M86 9h42v16H86Z" fill="#a295d1"/>
      <circle cx="107" cy="17" r="8" fill="#66578d"/><circle cx="107" cy="17" r="4" fill="#9be5fc"/>
    </g> : floor % 2 === 0 || floor === 1 ? <g><path d="M84 44V30h47v14m-35 0V30" fill="#e4a366"/><path d="M81 27h53v5H81Z" fill="#ffcf86"/>
      <path d="M96 27v-9h13v9m4 0V12h4v15m3 0V16h5v11" fill="#82cbbb"/></g> :
      <g><rect x="87" y="20" width="42" height="20" rx="6" fill="#ed9583"/><path d="M87 43v-4m41 0v4m-45-4V27h9v5h32v-5h9v12Z" fill="#ffb094"/></g>}
    {![3,6,9].includes(floor) && <path d="M106 0v6m-9 7 5-7h8l5 7Z" fill="#ffda65"/>}
  </svg>;
});
