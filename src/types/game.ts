export type MissionId = 'speed_run' | 'parking_pro' | 'fuel_saver' | 'free_cruise';

export type CarId = 'metro_sedan' | 'apex_coupe' | 'city_cab' | 'urban_suv';

export type CameraMode = 'chase' | 'hood' | 'cockpit';

export type GearMode = 'D' | 'R';

export type GamePhase = 'menu' | 'playing' | 'paused' | 'gameover' | 'victory';

export interface CarSpec {
  id: CarId;
  name: string;
  category: string;
  colorHex: number;
  accentHex: number;
  topSpeedKmh: number;
  accel: number;
  handling: number;
  braking: number;
  fuelEfficiency: number;
  length: number;
  width: number;
  bodyHeight: number;
  cabinScale: number;
  isTaxi?: boolean;
  hasSpoiler?: boolean;
  hasRoofRails?: boolean;
}

export interface MissionSpec {
  id: MissionId;
  title: string;
  subtitle: string;
  objective: string;
  targetDistanceM: number;
  timeLimitSec: number;
  startingFuelPct: number;
  trafficDensity: number;
  hasParkingGoal: boolean;
  speedLimitKmh: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  missionId: MissionId;
  carId: CarId;
  cameraMode: CameraMode;
  gear: GearMode;
  speedKmh: number;
  rpmRatio: number;
  steerNormalized: number; // -1 (full left) to +1 (full right)
  score: number;
  coins: number;
  distanceM: number;
  targetDistanceM: number;
  fuelPct: number;
  healthPct: number;
  timeRemainingSec: number;
  elapsedSec: number;
  nearMissCount: number;
  parkingProgress: number; // 0 to 1
  parkingStatus: 'none' | 'approaching' | 'aligning' | 'hold';
  speedLimitKmh: number;
  endReason: string;
  eventBanner: string;
}

export const CAR_SPECS: Record<CarId, CarSpec> = {
  metro_sedan: {
    id: 'metro_sedan',
    name: 'Metro S4',
    category: 'Balanced Sedan',
    colorHex: 0x2563eb,
    accentHex: 0x93c5fd,
    topSpeedKmh: 155,
    accel: 24,
    handling: 1.0,
    braking: 38,
    fuelEfficiency: 1.0,
    length: 4.35,
    width: 1.88,
    bodyHeight: 0.62,
    cabinScale: 1.0,
  },
  apex_coupe: {
    id: 'apex_coupe',
    name: 'Apex GT',
    category: 'Sport Coupe',
    colorHex: 0xdc2626,
    accentHex: 0xfca5a5,
    topSpeedKmh: 190,
    accel: 31,
    handling: 1.18,
    braking: 44,
    fuelEfficiency: 0.84,
    length: 4.25,
    width: 1.92,
    bodyHeight: 0.54,
    cabinScale: 0.88,
    hasSpoiler: true,
  },
  city_cab: {
    id: 'city_cab',
    name: 'Metro Cab',
    category: 'Urban Taxi',
    colorHex: 0xeab308,
    accentHex: 0xfef08a,
    topSpeedKmh: 145,
    accel: 22,
    handling: 1.06,
    braking: 36,
    fuelEfficiency: 1.12,
    length: 4.4,
    width: 1.88,
    bodyHeight: 0.64,
    cabinScale: 1.02,
    isTaxi: true,
  },
  urban_suv: {
    id: 'urban_suv',
    name: 'Atlas SUV',
    category: 'Heavy Utility',
    colorHex: 0x0f766e,
    accentHex: 0x5eead4,
    topSpeedKmh: 148,
    accel: 21,
    handling: 0.92,
    braking: 35,
    fuelEfficiency: 0.9,
    length: 4.65,
    width: 2.02,
    bodyHeight: 0.76,
    cabinScale: 1.16,
    hasRoofRails: true,
  },
};

export const MISSION_SPECS: Record<MissionId, MissionSpec> = {
  speed_run: {
    id: 'speed_run',
    title: 'City Express',
    subtitle: 'Traffic Sprint',
    objective: 'Cover 1,200 m through live avenue traffic before time expires.',
    targetDistanceM: 1200,
    timeLimitSec: 75,
    startingFuelPct: 100,
    trafficDensity: 1.0,
    hasParkingGoal: false,
    speedLimitKmh: 110,
  },
  parking_pro: {
    id: 'parking_pro',
    title: 'Precision Bay',
    subtitle: 'Park & Align',
    objective: 'Drive 380 m to the marked bay and park cleanly inside the lines.',
    targetDistanceM: 380,
    timeLimitSec: 90,
    startingFuelPct: 100,
    trafficDensity: 0.65,
    hasParkingGoal: true,
    speedLimitKmh: 70,
  },
  fuel_saver: {
    id: 'fuel_saver',
    title: 'Eco Run',
    subtitle: 'Fuel Discipline',
    objective: 'Reach 1,000 m on limited fuel. Coast smoothly and grab fuel cans.',
    targetDistanceM: 1000,
    timeLimitSec: 95,
    startingFuelPct: 48,
    trafficDensity: 0.85,
    hasParkingGoal: false,
    speedLimitKmh: 85,
  },
  free_cruise: {
    id: 'free_cruise',
    title: 'Free Cruise',
    subtitle: 'Open City Loop',
    objective: 'Endless urban driving to practice steering, cameras, and traffic flow.',
    targetDistanceM: 0,
    timeLimitSec: 0,
    startingFuelPct: 100,
    trafficDensity: 0.8,
    hasParkingGoal: false,
    speedLimitKmh: 120,
  },
};
