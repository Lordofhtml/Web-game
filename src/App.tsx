/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { DrivingHUD } from './components/DrivingHUD';
import { MissionOverlay } from './components/MissionOverlay';
import { DrDrivingEngine } from './game/DrDrivingEngine';
import {
  CameraMode,
  CarId,
  GearMode,
  HudSnapshot,
  MISSION_SPECS,
  MissionId,
} from './types/game';

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  missionId: 'speed_run',
  carId: 'metro_sedan',
  cameraMode: 'chase',
  gear: 'D',
  speedKmh: 0,
  rpmRatio: 0.14,
  steerNormalized: 0,
  score: 0,
  coins: 0,
  distanceM: 0,
  targetDistanceM: MISSION_SPECS.speed_run.targetDistanceM,
  fuelPct: 100,
  healthPct: 100,
  timeRemainingSec: MISSION_SPECS.speed_run.timeLimitSec,
  elapsedSec: 0,
  nearMissCount: 0,
  parkingProgress: 0,
  parkingStatus: 'none',
  speedLimitKmh: MISSION_SPECS.speed_run.speedLimitKmh,
  endReason: '',
  eventBanner: '',
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<DrDrivingEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [selectedMission, setSelectedMission] = useState<MissionId>('speed_run');
  const [selectedCar, setSelectedCar] = useState<CarId>('metro_sedan');
  const [muted, setMuted] = useState(false);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const inputTrackerRef = useRef({
    keys: new Set<string>(),
    touchThrottle: false,
    touchBrake: false,
    touchSteer: null as number | null,
  });

  const phaseRef = useRef(hud.phase);
  phaseRef.current = hud.phase;

  const selectedMissionRef = useRef(selectedMission);
  selectedMissionRef.current = selectedMission;

  const selectedCarRef = useRef(selectedCar);
  selectedCarRef.current = selectedCar;

  const syncEngineInput = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const { keys, touchThrottle, touchBrake, touchSteer } = inputTrackerRef.current;

    const keyUp = keys.has('KeyW') || keys.has('ArrowUp');
    const keyDown = keys.has('KeyS') || keys.has('ArrowDown');
    const keyLeft = keys.has('KeyA') || keys.has('ArrowLeft');
    const keyRight = keys.has('KeyD') || keys.has('ArrowRight');
    const handbrake = keys.has('Space');

    const throttle = keyUp || touchThrottle ? 1 : 0;
    const brake = keyDown || touchBrake ? 1 : 0;
    let steer = 0;
    if (touchSteer !== null) {
      steer = touchSteer;
    } else {
      if (keyLeft) steer -= 1;
      if (keyRight) steer += 1;
    }

    engine.setInput({ throttle, brake, steer, handbrake });
  }, []);

  // Initialize Three.js engine once in dedicated container ref
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const engine = new DrDrivingEngine(
      container,
      (snapshot) => setHud(snapshot),
      (lost) => setContextLost(lost)
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Keyboard bindings
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.repeat) return;

      const engine = engineRef.current;
      if (!engine) return;

      if (e.code === 'KeyC') {
        engine.cycleCamera();
        return;
      }
      if (e.code === 'KeyH') {
        setControlsCollapsed((prev) => !prev);
        return;
      }
      if (e.code === 'KeyR' && phaseRef.current !== 'menu') {
        engine.restartMission();
        return;
      }
      if (e.code === 'Escape') {
        if (phaseRef.current === 'playing') engine.setPhase('paused');
        else if (phaseRef.current === 'paused') engine.setPhase('playing');
        return;
      }
      if (e.code === 'Enter' && phaseRef.current === 'menu') {
        engine.startMission(selectedMissionRef.current, selectedCarRef.current);
        return;
      }

      inputTrackerRef.current.keys.add(e.code);
      syncEngineInput();
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      inputTrackerRef.current.keys.delete(e.code);
      syncEngineInput();
    };

    const handleBlur = () => {
      inputTrackerRef.current.keys.clear();
      inputTrackerRef.current.touchThrottle = false;
      inputTrackerRef.current.touchBrake = false;
      inputTrackerRef.current.touchSteer = null;
      syncEngineInput();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [syncEngineInput]);

  const handleSelectCar = (carId: CarId) => {
    setSelectedCar(carId);
    engineRef.current?.spawnPlayerCar(carId);
  };

  const handleStart = () => {
    engineRef.current?.startMission(selectedMission, selectedCar);
  };

  const handleResume = () => {
    engineRef.current?.setPhase('playing');
  };

  const handlePause = () => {
    engineRef.current?.setPhase('paused');
  };

  const handleRestart = () => {
    engineRef.current?.restartMission();
  };

  const handleBackToMenu = () => {
    engineRef.current?.setPhase('menu');
  };

  const handleToggleMute = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = !muted;
    engine.audio.unlock();
    engine.audio.setMuted(next);
    setMuted(next);
  };

  const handleCycleCamera = () => {
    engineRef.current?.cycleCamera();
  };

  const handleSetCameraMode = (mode: CameraMode) => {
    engineRef.current?.setCameraMode(mode);
  };

  const handleGearChange = (gear: GearMode) => {
    engineRef.current?.setGear(gear);
  };

  const handleTouchSteer = (val: number | null) => {
    inputTrackerRef.current.touchSteer = val;
    syncEngineInput();
  };

  const handlePedalChange = (pedal: 'throttle' | 'brake', pressed: boolean) => {
    if (pedal === 'throttle') {
      inputTrackerRef.current.touchThrottle = pressed;
    } else {
      inputTrackerRef.current.touchBrake = pressed;
    }
    syncEngineInput();
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0b0f17]">
      {/* Stable WebGL Mount Container (never re-rendered by HUD state) */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0b0f17] p-6 text-center">
          <div className="max-w-sm rounded-xl bg-slate-900 border border-white/12 p-6">
            <h2 className="font-display text-xl font-bold text-white">Graphics Context Paused</h2>
            <p className="mt-2 text-sm text-slate-400">
              WebGL rendering was interrupted by the browser. Reload or resume to restore the 3D view.
            </p>
          </div>
        </div>
      )}

      {/* Active Driving HUD */}
      {hud.phase === 'playing' && (
        <DrivingHUD
          hud={hud}
          muted={muted}
          controlsCollapsed={controlsCollapsed}
          onToggleCollapse={() => setControlsCollapsed((prev) => !prev)}
          onToggleMute={handleToggleMute}
          onCycleCamera={handleCycleCamera}
          onSetCameraMode={handleSetCameraMode}
          onPause={handlePause}
          onRestart={handleRestart}
          onGearChange={handleGearChange}
          onTouchSteer={handleTouchSteer}
          onPedalChange={handlePedalChange}
        />
      )}

      {/* Menu, Pause & End Summary Overlays */}
      <MissionOverlay
        hud={hud}
        selectedMission={selectedMission}
        selectedCar={selectedCar}
        onSelectMission={setSelectedMission}
        onSelectCar={handleSelectCar}
        onStart={handleStart}
        onResume={handleResume}
        onRestart={handleRestart}
        onBackToMenu={handleBackToMenu}
      />
    </main>
  );
}
