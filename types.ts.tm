
export type GameState = 'menu' | 'lobby' | 'playing' | 'gameover';

export interface Point {
  x: number;
  y: number;
}

export interface Orbit {
  id: string;
  x: number;
  y: number;
  radius: number;
}

export interface Collectible {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ownerId: string | null;
}

export interface Player {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  inOrbit: boolean;
  orbitCenter: Orbit | null;
  orbitAngle: number;
  orbitRadius: number;
  clockwise: boolean;
  isDashing: boolean;
  dashStartTime: number;
  alive: boolean;
  score: number;
  isBot: boolean;
}

export type NetworkMessage = 
  | { type: 'STATE_SYNC', players: Player[], collectibles: Collectible[], orbits: Orbit[] }
  | { type: 'PLAYER_JOINED', player: Player }
  | { type: 'ACTION', playerId: string }
  | { type: 'START_GAME' };

export const COLORS = [
  '#FF477E', // Neon Pink
  '#00D2FF', // Electric Blue
  '#00FF87', // Spring Green
  '#FFB400', // Gold
  '#9D50BB', // Purple
  '#F72585', // Vivid Pink
  '#4CC9F0', // Sky Blue
  '#7209B7', // Violet
  '#FF9E00', // Bright Orange
  '#3F37C9', // Indigo
  '#4895EF', // Cornflower
  '#B5179E'  // Magenta
];

export const GAME_WIDTH = 1200;
export const GAME_HEIGHT = 800;
export const PLAYER_RADIUS = 15;
export const COLLECTIBLE_RADIUS = 11;
export const MOVE_SPEED = 2.0; 
export const DASH_SPEED = 6.5;
export const DASH_DURATION = 350;
export const BASE_ORBIT_VELOCITY = 2.8; 
export const DASH_COOLDOWN = 500;
export const FRICTION = 0.995;
export const ORBIT_DETECTION_RANGE = 140;
