import React from 'react';
import { CAR_SPECS, CarId, HudSnapshot, MISSION_SPECS, MissionId } from '../types/game';

interface MissionOverlayProps {
  hud: HudSnapshot;
  selectedMission: MissionId;
  selectedCar: CarId;
  onSelectMission: (id: MissionId) => void;
  onSelectCar: (id: CarId) => void;
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onBackToMenu: () => void;
}

const CAR_LIST = Object.values(CAR_SPECS);
const MISSION_LIST = Object.values(MISSION_SPECS);

export const MissionOverlay: React.FC<MissionOverlayProps> = ({
  hud,
  selectedMission,
  selectedCar,
  onSelectMission,
  onSelectCar,
  onStart,
  onResume,
  onRestart,
  onBackToMenu,
}) => {
  if (hud.phase === 'playing') return null;

  if (hud.phase === 'paused') {
    return (
      <div className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-[#060910]/65">
        <div className="w-full max-w-sm rounded-xl bg-[#0d131f] border border-white/12 p-6 shadow-2xl">
          <h2 className="font-display text-2xl font-bold text-white">Game Paused</h2>
          <p className="mt-1 text-sm text-slate-400">
            {MISSION_SPECS[hud.missionId].title} · {CAR_SPECS[hud.carId].name}
          </p>

          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full py-2.5 px-4 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              Resume Driving
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="w-full py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm transition-colors cursor-pointer"
            >
              Restart Mission
            </button>
            <button
              type="button"
              onClick={onBackToMenu}
              className="w-full py-2.5 px-4 rounded-lg border border-white/12 hover:bg-white/5 text-slate-300 font-medium text-sm transition-colors cursor-pointer"
            >
              Garage & Missions
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === 'victory' || hud.phase === 'gameover') {
    const isWin = hud.phase === 'victory';
    return (
      <div className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-[#060910]/70">
        <div className="w-full max-w-md rounded-xl bg-[#0d131f] border border-white/12 p-6 shadow-2xl">
          <div className="text-xs font-medium text-slate-400">
            {MISSION_SPECS[hud.missionId].title} · {CAR_SPECS[hud.carId].name}
          </div>
          <h2
            className={`mt-1 font-display text-3xl font-bold ${
              isWin ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {isWin ? 'Mission Complete' : 'Run Ended'}
          </h2>
          <p className="mt-1 text-sm text-slate-300">{hud.endReason}</p>

          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-b border-white/10 py-4 text-sm">
            <div>
              <div className="text-xs text-slate-400">Final Score</div>
              <div className="font-mono-num text-xl font-bold text-amber-400">{hud.score}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Distance Covered</div>
              <div className="font-mono-num text-xl font-bold text-white">{hud.distanceM} m</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Near Misses</div>
              <div className="font-mono-num text-base font-semibold text-slate-200">{hud.nearMissCount}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Coins Collected</div>
              <div className="font-mono-num text-base font-semibold text-slate-200">{hud.coins}</div>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              onClick={onRestart}
              className="flex-1 py-2.5 px-4 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              Drive Again
            </button>
            <button
              type="button"
              onClick={onBackToMenu}
              className="py-2.5 px-4 rounded-lg border border-white/12 hover:bg-white/5 text-slate-200 font-medium text-sm transition-colors cursor-pointer"
            >
              Garage
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Menu Phase: Positioned cleanly on left/bottom so the live 3D car showroom stays clear in center-right
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-6">
      <div className="pointer-events-auto max-w-md w-full rounded-xl bg-[#0b0f17]/92 border border-white/12 p-5 shadow-2xl">
        <div className="flex items-baseline justify-between">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Dr. Driving 3D
          </h1>
          <span className="text-xs text-slate-400">Urban Simulator</span>
        </div>

        {/* Mission Selection */}
        <div className="mt-4">
          <div className="text-xs font-medium text-slate-400 mb-2">Select Mission</div>
          <div className="grid grid-cols-2 gap-2">
            {MISSION_LIST.map((m) => {
              const active = selectedMission === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMission(m.id)}
                  className={`text-left rounded-lg p-2.5 border transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-400/15 border-amber-400 text-white'
                      : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="text-sm font-semibold leading-tight">{m.title}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{m.subtitle}</div>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-300 leading-relaxed">
            {MISSION_SPECS[selectedMission].objective}
          </p>
        </div>

        {/* Garage Car Selection */}
        <div className="mt-4">
          <div className="text-xs font-medium text-slate-400 mb-2">Select Vehicle</div>
          <div className="grid grid-cols-2 gap-2">
            {CAR_LIST.map((c) => {
              const active = selectedCar === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectCar(c.id)}
                  className={`text-left rounded-lg p-2.5 border transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-400/15 border-sky-400 text-white'
                      : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{c.name}</span>
                    <span
                      className="w-3 h-3 rounded-sm shrink-0 border border-white/25"
                      style={{ backgroundColor: `#${c.colorHex.toString(16).padStart(6, '0')}` }}
                    />
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {c.category} · {c.topSpeedKmh} km/h
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary Action */}
        <button
          type="button"
          onClick={onStart}
          className="mt-5 w-full py-3 px-4 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-base tracking-wide transition-colors cursor-pointer"
        >
          Start Driving
        </button>

        {/* Clean Controls Hint */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>W/S or ↑/↓ · Gas & Brake</span>
          <span>A/D or ←/→ · Steer</span>
          <span>C · Camera · Space · Handbrake</span>
        </div>
      </div>
    </div>
  );
};
