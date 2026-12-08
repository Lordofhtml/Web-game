import React from 'react';
import { Camera, ChevronDown, ChevronUp, Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { CameraMode, GearMode, HudSnapshot, MISSION_SPECS } from '../types/game';
import { SteeringWheel } from './SteeringWheel';

interface DrivingHUDProps {
  hud: HudSnapshot;
  muted: boolean;
  controlsCollapsed: boolean;
  onToggleCollapse: () => void;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onSetCameraMode: (mode: CameraMode) => void;
  onPause: () => void;
  onRestart: () => void;
  onGearChange: (gear: GearMode) => void;
  onTouchSteer: (val: number | null) => void;
  onPedalChange: (pedal: 'throttle' | 'brake', pressed: boolean) => void;
}

export const DrivingHUD: React.FC<DrivingHUDProps> = ({
  hud,
  muted,
  controlsCollapsed,
  onToggleCollapse,
  onToggleMute,
  onCycleCamera,
  onSetCameraMode,
  onPause,
  onRestart,
  onGearChange,
  onTouchSteer,
  onPedalChange,
}) => {
  const mission = MISSION_SPECS[hud.missionId];
  const progressPct =
    mission.targetDistanceM > 0
      ? Math.min(100, Math.round((hud.distanceM / mission.targetDistanceM) * 100))
      : 0;
  const overSpeed = hud.speedKmh > hud.speedLimitKmh;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4">
      {/* Compact Top HUD Bar */}
      <div className="flex items-start justify-between gap-3">
        {/* Left: Mission Telemetry */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-[#0b0f17]/90 border border-white/12 px-3.5 py-2 text-xs text-slate-200">
          <div className="flex items-baseline gap-1.5">
            <span className="text-slate-400">Score</span>
            <span className="font-mono-num text-sm font-bold text-amber-400">{hud.score}</span>
          </div>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-slate-400">Dist</span>
            <span className="font-mono-num text-sm font-semibold text-white">
              {hud.distanceM}
              {mission.targetDistanceM > 0 ? ` / ${mission.targetDistanceM} m` : ' m'}
            </span>
          </div>
          {mission.timeLimitSec > 0 && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-slate-400">Time</span>
                <span
                  className={`font-mono-num text-sm font-bold ${
                    hud.timeRemainingSec <= 12 ? 'text-rose-400' : 'text-white'
                  }`}
                >
                  {hud.timeRemainingSec}s
                </span>
              </div>
            </>
          )}
          <span className="text-slate-600" aria-hidden="true">·</span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-slate-400">Fuel</span>
            <span
              className={`font-mono-num text-sm font-semibold ${
                hud.fuelPct <= 20 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {hud.fuelPct}%
            </span>
          </div>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-slate-400">Hull</span>
            <span
              className={`font-mono-num text-sm font-semibold ${
                hud.healthPct <= 35 ? 'text-rose-400' : 'text-sky-300'
              }`}
            >
              {hud.healthPct}%
            </span>
          </div>
        </div>

        {/* Right: Quick Action Buttons */}
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-lg bg-[#0b0f17]/90 border border-white/12 p-1">
          <button
            type="button"
            onClick={onCycleCamera}
            title="Cycle Camera (C)"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline capitalize">{hud.cameraMode}</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? 'Unmute Audio' : 'Mute Audio'}
            className="p-1.5 rounded-md text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
          <button
            type="button"
            onClick={onRestart}
            title="Restart (R)"
            className="p-1.5 rounded-md text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onPause}
            title="Pause (Esc)"
            className="p-1.5 rounded-md text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center Unobstructed Feedback Banners (only appear briefly or near parking bay) */}
      <div className="flex flex-col items-center gap-2 pointer-events-none">
        {hud.eventBanner && (
          <div className="rounded-md bg-[#0b0f17]/90 border border-amber-400/40 px-3.5 py-1 text-xs font-semibold text-amber-300 tracking-wide">
            {hud.eventBanner}
          </div>
        )}

        {hud.parkingStatus !== 'none' && (
          <div className="rounded-lg bg-[#0b0f17]/90 border border-emerald-400/35 px-4 py-2 text-center min-w-[210px]">
            <div className="text-xs font-medium text-emerald-300">
              {hud.parkingStatus === 'approaching' && 'Follow lane to Parking Bay ahead'}
              {hud.parkingStatus === 'aligning' && 'Pull into the emerald bay and stop'}
              {hud.parkingStatus === 'hold' && 'Hold steady — Parking lock'}
            </div>
            {hud.parkingProgress > 0 && (
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-all duration-75"
                  style={{ width: `${Math.round(hud.parkingProgress * 100)}%` }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Driving Controls & Collapsible Dock */}
      <div className="flex flex-col items-center gap-2">
        {/* Collapse Toggle Handle */}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="pointer-events-auto flex items-center gap-1.5 rounded-md bg-[#0b0f17]/90 border border-white/12 px-3 py-1 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          {controlsCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Show Controls (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Hide Controls (H)</span>
            </>
          )}
        </button>

        {!controlsCollapsed && (
          <div className="w-full flex items-end justify-between gap-3">
            {/* Bottom-Left: Steering Wheel */}
            <div className="pointer-events-auto flex items-center gap-3">
              <SteeringWheel steerNormalized={hud.steerNormalized} onSteerChange={onTouchSteer} />
            </div>

            {/* Bottom-Center: Compact Dock (Gear, Camera Presets, Progress) */}
            <div className="pointer-events-auto hidden md:flex items-center gap-3 rounded-lg bg-[#0b0f17]/90 border border-white/12 px-3.5 py-2">
              <div className="flex items-center gap-1 bg-slate-900 rounded-md p-0.5 border border-white/10">
                <button
                  type="button"
                  onClick={() => onGearChange('D')}
                  className={`px-2.5 py-1 rounded text-xs font-display font-bold transition-colors cursor-pointer ${
                    hud.gear === 'D' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  D
                </button>
                <button
                  type="button"
                  onClick={() => onGearChange('R')}
                  className={`px-2.5 py-1 rounded text-xs font-display font-bold transition-colors cursor-pointer ${
                    hud.gear === 'R' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  R
                </button>
              </div>

              <div className="h-5 w-px bg-white/10" />

              <div className="flex items-center gap-1">
                {(['chase', 'hood', 'cockpit'] as CameraMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onSetCameraMode(mode)}
                    className={`px-2.5 py-1 rounded text-xs font-medium capitalize transition-colors cursor-pointer ${
                      hud.cameraMode === mode
                        ? 'bg-white/15 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              {mission.targetDistanceM > 0 && (
                <>
                  <div className="h-5 w-px bg-white/10" />
                  <div className="flex items-center gap-2 text-xs text-slate-300">
                    <div className="w-20 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-400"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <span className="font-mono-num text-[11px]">{progressPct}%</span>
                  </div>
                </>
              )}
            </div>

            {/* Bottom-Right: Digital Speedometer + Brake / Gas Pedals */}
            <div className="pointer-events-auto flex items-end gap-3">
              {/* Mobile/Compact Gear Switch */}
              <div className="flex md:hidden flex-col gap-1 bg-[#0b0f17]/90 rounded-md p-1 border border-white/12">
                <button
                  type="button"
                  onClick={() => onGearChange('D')}
                  className={`px-2 py-1 rounded text-xs font-display font-bold cursor-pointer ${
                    hud.gear === 'D' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  D
                </button>
                <button
                  type="button"
                  onClick={() => onGearChange('R')}
                  className={`px-2 py-1 rounded text-xs font-display font-bold cursor-pointer ${
                    hud.gear === 'R' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  R
                </button>
              </div>

              {/* Speedometer Cluster */}
              <div className="rounded-lg bg-[#0b0f17]/90 border border-white/12 px-3 py-2 text-right min-w-[92px]">
                <div className="flex items-baseline justify-end gap-1">
                  <span
                    className={`font-display font-bold text-2xl sm:text-3xl leading-none font-mono-num ${
                      overSpeed ? 'text-amber-400' : 'text-white'
                    }`}
                  >
                    {hud.speedKmh}
                  </span>
                  <span className="text-[11px] text-slate-400">km/h</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-75 ${
                      hud.rpmRatio > 0.85 ? 'bg-rose-500' : 'bg-sky-400'
                    }`}
                    style={{ width: `${Math.round(hud.rpmRatio * 100)}%` }}
                  />
                </div>
              </div>

              {/* Tactile Brake & Gas Pedals */}
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  aria-label="Brake Pedal"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    onPedalChange('brake', true);
                  }}
                  onPointerUp={() => onPedalChange('brake', false)}
                  onPointerCancel={() => onPedalChange('brake', false)}
                  className="w-12 h-16 sm:w-14 sm:h-20 rounded-md bg-slate-900/95 border border-rose-500/40 active:bg-rose-600/30 active:translate-y-0.5 flex flex-col items-center justify-end pb-2 transition-transform touch-none cursor-pointer"
                >
                  <div className="w-7 h-1 bg-rose-400/70 rounded mb-1" />
                  <span className="text-[10px] font-semibold text-rose-300">Brake</span>
                </button>

                <button
                  type="button"
                  aria-label="Gas Pedal"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    onPedalChange('throttle', true);
                  }}
                  onPointerUp={() => onPedalChange('throttle', false)}
                  onPointerCancel={() => onPedalChange('throttle', false)}
                  className="w-12 h-20 sm:w-14 sm:h-24 rounded-md bg-slate-900/95 border border-emerald-500/40 active:bg-emerald-600/30 active:translate-y-0.5 flex flex-col items-center justify-end pb-2 transition-transform touch-none cursor-pointer"
                >
                  <div className="w-7 h-1 bg-emerald-400/80 rounded mb-1" />
                  <span className="text-[10px] font-semibold text-emerald-300">Gas</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
