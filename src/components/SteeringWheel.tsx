import React, { useCallback, useRef } from 'react';

interface SteeringWheelProps {
  steerNormalized: number; // -1 (left) to +1 (right)
  onSteerChange: (value: number | null) => void; // null = released
}

export const SteeringWheel: React.FC<SteeringWheelProps> = ({ steerNormalized, onSteerChange }) => {
  const wheelRef = useRef<HTMLDivElement>(null);
  const draggingPointerId = useRef<number | null>(null);
  const startAngleRef = useRef(0);
  const currentValueRef = useRef(0);

  const getPointerAngle = useCallback((clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    return Math.atan2(clientY - cy, clientX - cx);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingPointerId.current = e.pointerId;
    startAngleRef.current = getPointerAngle(e.clientX, e.clientY);
    currentValueRef.current = steerNormalized;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingPointerId.current !== e.pointerId) return;
    const angle = getPointerAngle(e.clientX, e.clientY);
    let delta = angle - startAngleRef.current;
    // Wrap delta cleanly to [-PI, PI]
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    startAngleRef.current = angle;

    const next = Math.max(-1, Math.min(1, currentValueRef.current + delta / 1.45));
    currentValueRef.current = next;
    onSteerChange(next);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingPointerId.current !== e.pointerId) return;
    draggingPointerId.current = null;
    currentValueRef.current = 0;
    onSteerChange(null);
  };

  const visualDeg = steerNormalized * 135;

  return (
    <div
      ref={wheelRef}
      role="slider"
      aria-label="Steering Wheel"
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={Math.round(steerNormalized * 100)}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full cursor-grab active:cursor-grabbing touch-none select-none flex items-center justify-center"
      style={{
        transform: `rotate(${visualDeg}deg)`,
        transition: draggingPointerId.current !== null ? 'none' : 'transform 60ms linear',
      }}
    >
      <svg viewBox="0 0 120 120" className="w-full h-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.65)]">
        {/* Outer Grip Ring */}
        <circle
          cx="60"
          cy="60"
          r="50"
          fill="none"
          stroke="#1e293b"
          strokeWidth="12"
        />
        <circle
          cx="60"
          cy="60"
          r="50"
          fill="none"
          stroke="#475569"
          strokeWidth="2"
        />
        {/* Top Center Racing Stripe */}
        <rect x="57" y="4" width="6" height="12" rx="1.5" fill="#f59e0b" />
        {/* Spokes */}
        <path d="M16 58 L46 58 L46 66 L16 66 Z" fill="#334155" />
        <path d="M74 58 L104 58 L104 66 L74 66 Z" fill="#334155" />
        <path d="M55 72 L65 72 L63 106 L57 106 Z" fill="#334155" />
        {/* Center Horn Hub */}
        <circle cx="60" cy="60" r="18" fill="#0f172a" stroke="#64748b" strokeWidth="2.5" />
        <circle cx="60" cy="60" r="7" fill="#f59e0b" />
      </svg>
    </div>
  );
};
