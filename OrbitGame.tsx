
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { 
  Player, Orbit, Collectible, 
  GAME_WIDTH, GAME_HEIGHT, 
  PLAYER_RADIUS, COLLECTIBLE_RADIUS,
  MOVE_SPEED, DASH_SPEED, DASH_DURATION, 
  BASE_ORBIT_VELOCITY, DASH_COOLDOWN, FRICTION,
  ORBIT_DETECTION_RANGE, NetworkMessage
} from '../types';

interface OrbitGameProps {
  initialPlayers: Player[];
  myPlayerId: string;
  onGameOver: (winner: Player | null) => void;
  isHost: boolean;
  connections: any[];
}

const OrbitGame: React.FC<OrbitGameProps> = ({ initialPlayers, myPlayerId, onGameOver, isHost, connections }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [countdown, setCountdown] = useState<number | string | null>(3);
  const requestRef = useRef<number | undefined>(undefined);
  
  const playersRef = useRef<Player[]>(initialPlayers);
  const orbitsRef = useRef<Orbit[]>([]);
  const collectiblesRef = useRef<Collectible[]>([]);
  const lastDashTimeRef = useRef<Record<string, number>>({});
  const isStartedRef = useRef(false);
  const frameCountRef = useRef(0);

  // Networking Listener
  useEffect(() => {
    connections.forEach(conn => {
      conn.on('data', (data: NetworkMessage) => {
        if (!isHost && data.type === 'STATE_SYNC') {
          playersRef.current = data.players;
          collectiblesRef.current = data.collectibles;
          if (orbitsRef.current.length === 0 && data.orbits.length > 0) {
            orbitsRef.current = data.orbits;
          }
        } else if (isHost && data.type === 'ACTION') {
          triggerPlayerAction(data.playerId);
        }
      });
    });
  }, [connections, isHost]);

  const triggerPlayerAction = (pid: string) => {
    const now = Date.now();
    const p = playersRef.current.find(player => player.id === pid);
    if (!p || !p.alive) return;

    if (p.inOrbit) {
        const tangent = p.orbitAngle + (p.clockwise ? Math.PI / 2 : -Math.PI / 2);
        p.inOrbit = false; p.orbitCenter = null;
        p.vx = Math.cos(tangent) * DASH_SPEED; p.vy = Math.sin(tangent) * DASH_SPEED;
        p.isDashing = true; p.dashStartTime = now;
        lastDashTimeRef.current[pid] = now;
    } else {
        let nearestOrbit: Orbit | null = null;
        let minDist = Infinity;
        orbitsRef.current.forEach(o => {
          const d = Math.sqrt((p.x - o.x) ** 2 + (p.y - o.y) ** 2);
          if (d < ORBIT_DETECTION_RANGE && d < minDist) { minDist = d; nearestOrbit = o; }
        });

        if (nearestOrbit) {
            p.inOrbit = true; p.orbitCenter = nearestOrbit;
            p.orbitAngle = Math.atan2(p.y - nearestOrbit.y, p.x - nearestOrbit.x);
            p.orbitRadius = minDist; p.vx = 0; p.vy = 0;
            p.clockwise = Math.random() > 0.5;
        } else if (now - (lastDashTimeRef.current[pid] || 0) >= DASH_COOLDOWN) {
            const angle = Math.atan2(p.vy, p.vx);
            p.vx = Math.cos(angle) * DASH_SPEED; p.vy = Math.sin(angle) * DASH_SPEED;
            p.isDashing = true; p.dashStartTime = now;
            lastDashTimeRef.current[pid] = now;
        }
    }
  };

  const handleAction = useCallback(() => {
    if (!isStartedRef.current) return;
    if (isHost) {
      triggerPlayerAction(myPlayerId);
    } else {
      if (connections[0]?.open) {
        connections[0].send({ type: 'ACTION', playerId: myPlayerId });
      }
    }
  }, [isHost, connections, myPlayerId]);

  const resolveCollision = (p1: any, p2: any) => {
    const dx = p1.x - p2.x; const dy = p1.y - p2.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const minDistance = p1.radius + p2.radius;
    if (distance < minDistance && distance > 0) {
      const nx = dx / distance; const ny = dy / distance;
      const rvx = p1.vx - p2.vx; const rvy = p1.vy - p2.vy;
      const velAlongNormal = rvx * nx + rvy * ny;
      if (velAlongNormal < 0) {
        const e = 1.0; let j = -(1 + e) * velAlongNormal; j /= 1 / p1.mass + 1 / p2.mass;
        const impulseX = j * nx; const impulseY = j * ny;
        p1.vx += (1 / p1.mass) * impulseX; p1.vy += (1 / p1.mass) * impulseY;
        p2.vx -= (1 / p2.mass) * impulseX; p2.vy -= (1 / p2.mass) * impulseY;
        const correction = Math.max(minDistance - distance, 0) / (1 / p1.mass + 1 / p2.mass) * 0.9;
        p1.x += nx * correction * (1 / p1.mass); p1.y += ny * correction * (1 / p1.mass);
        p2.x -= nx * correction * (1 / p2.mass); p2.y -= ny * correction * (1 / p2.mass);
      }
    }
  };

  useEffect(() => {
    if (isHost) {
        const numOrbits = 8;
        for (let i = 0; i < numOrbits; i++) {
            orbitsRef.current.push({ 
                id: `o-${i}`, 
                x: 200 + Math.random() * (GAME_WIDTH - 400), 
                y: 150 + Math.random() * (GAME_HEIGHT - 300), 
                radius: 40 + Math.random() * 60 
            });
        }
        collectiblesRef.current = Array.from({length: 30}).map((_, i) => ({
            id: `c-${i}`, x: Math.random()*GAME_WIDTH, y: Math.random()*GAME_HEIGHT, vx: (Math.random()-0.5), vy: (Math.random()-0.5), ownerId: null
        }));
    }

    let count = 3;
    const interval = setInterval(() => {
        if (count > 0) {
          setCountdown(count);
          count--;
        } else if (count === 0) {
          setCountdown("GO!");
          count--;
        } else {
          setCountdown(null);
          isStartedRef.current = true;
          clearInterval(interval);
        }
    }, 1000);
    return () => clearInterval(interval);
  }, [isHost]);

  const update = useCallback(() => {
    if (!isStartedRef.current || !isHost) {
      if (isHost && frameCountRef.current < 10) {
        frameCountRef.current++;
        const syncData: NetworkMessage = { 
          type: 'STATE_SYNC', 
          players: playersRef.current, 
          collectibles: collectiblesRef.current, 
          orbits: orbitsRef.current 
        };
        connections.forEach(c => { if (c.open) c.send(syncData); });
      }
      return;
    }
    
    const now = Date.now();
    frameCountRef.current++;

    // Add new white balls occasionally to increase tension
    if (frameCountRef.current % 400 === 0 && collectiblesRef.current.length < 100) {
       collectiblesRef.current.push({
            id: `c-dyn-${frameCountRef.current}`, 
            x: Math.random()*GAME_WIDTH, 
            y: Math.random()*GAME_HEIGHT, 
            vx: (Math.random()-0.5) * 1.5, 
            vy: (Math.random()-0.5) * 1.5, 
            ownerId: null
        });
    }

    // Physics only on HOST
    collectiblesRef.current = collectiblesRef.current.map(c => {
      let nx = c.x + c.vx; let ny = c.y + c.vy;
      let nvx = c.vx; let nvy = c.vy;
      if (nx <= COLLECTIBLE_RADIUS || nx >= GAME_WIDTH - COLLECTIBLE_RADIUS) nvx *= -1;
      if (ny <= COLLECTIBLE_RADIUS || ny >= GAME_HEIGHT - COLLECTIBLE_RADIUS) nvy *= -1;
      return { ...c, x: nx, y: ny, vx: nvx, vy: nvy };
    });

    playersRef.current.forEach(p => {
      if (!p.alive) return;

      if (p.isBot && Math.random() < 0.035) triggerPlayerAction(p.id);

      if (p.isDashing && now - p.dashStartTime > DASH_DURATION) p.isDashing = false;
      
      if (p.inOrbit && p.orbitCenter) {
        const angVel = BASE_ORBIT_VELOCITY / p.orbitRadius;
        p.orbitAngle += p.clockwise ? angVel : -angVel;
        p.x = p.orbitCenter.x + Math.cos(p.orbitAngle) * p.orbitRadius;
        p.y = p.orbitCenter.y + Math.sin(p.orbitAngle) * p.orbitRadius;
      } else {
        p.vx *= FRICTION; p.vy *= FRICTION;
        const speed = Math.sqrt(p.vx**2 + p.vy**2);
        if (speed < MOVE_SPEED && !p.isDashing) {
            const angle = speed === 0 ? Math.random() * Math.PI * 2 : Math.atan2(p.vy, p.vx);
            p.vx = Math.cos(angle) * MOVE_SPEED; p.vy = Math.sin(angle) * MOVE_SPEED;
        }
        p.x += p.vx; p.y += p.vy;
        if (p.x <= PLAYER_RADIUS) { p.vx *= -1; p.x = PLAYER_RADIUS; }
        if (p.x >= GAME_WIDTH - PLAYER_RADIUS) { p.vx *= -1; p.x = GAME_WIDTH - PLAYER_RADIUS; }
        if (p.y <= PLAYER_RADIUS) { p.vy *= -1; p.y = PLAYER_RADIUS; }
        if (p.y >= GAME_HEIGHT - PLAYER_RADIUS) { p.vy *= -1; p.y = GAME_HEIGHT - PLAYER_RADIUS; }
      }

      collectiblesRef.current.forEach(c => {
        const dist = Math.sqrt((p.x - c.x)**2 + (p.y - c.y)**2);
        if (dist < PLAYER_RADIUS + COLLECTIBLE_RADIUS + 5) {
            if (c.ownerId && c.ownerId !== p.id && !p.isDashing) { 
                p.alive = false; 
                return; 
            }
            if (!c.ownerId) c.ownerId = p.id;
            if (dist < PLAYER_RADIUS + COLLECTIBLE_RADIUS) {
                const physP = { ...p, mass: 1.5, radius: PLAYER_RADIUS };
                const physC = { ...c, mass: 0.5, radius: COLLECTIBLE_RADIUS };
                resolveCollision(physP, physC);
                if (p.inOrbit) { p.inOrbit = false; p.orbitCenter = null; }
                p.x = physP.x; p.y = physP.y; p.vx = physP.vx; p.vy = physP.vy;
                c.x = physC.x; c.y = physC.y; c.vx = physC.vx; c.vy = physC.vy;
            }
        }
      });
    });

    // Broadcast full state
    const syncData: NetworkMessage = { 
        type: 'STATE_SYNC', 
        players: playersRef.current, 
        collectibles: collectiblesRef.current, 
        orbits: orbitsRef.current 
    };
    connections.forEach(c => { if (c.open) c.send(syncData); });

    const alive = playersRef.current.filter(p => p.alive);
    if (alive.length <= 1 && playersRef.current.length > 1) {
        onGameOver(alive[0] || null);
        isStartedRef.current = false;
    }
  }, [isHost, connections, myPlayerId, onGameOver]);

  const draw = useCallback((ctx: CanvasRenderingContext2D) => {
    ctx.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    ctx.fillStyle = '#020617'; ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    
    // Aesthetic Grid
    ctx.strokeStyle = 'rgba(255,255,255,0.03)'; ctx.lineWidth = 1;
    for (let x = 0; x < GAME_WIDTH; x += 100) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, GAME_HEIGHT); ctx.stroke(); }
    for (let y = 0; y < GAME_HEIGHT; y += 100) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(GAME_WIDTH, y); ctx.stroke(); }

    // Orbits
    orbitsRef.current.forEach(o => {
      ctx.beginPath(); ctx.arc(o.x, o.y, o.radius, 0, Math.PI * 2); 
      ctx.strokeStyle = 'rgba(255,255,255,0.1)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(o.x, o.y, 4, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    });

    // Balls (Territory)
    collectiblesRef.current.forEach(c => {
      const owner = playersRef.current.find(p => p.id === c.ownerId);
      ctx.beginPath(); ctx.arc(c.x, c.y, COLLECTIBLE_RADIUS, 0, Math.PI * 2);
      if (owner) {
        ctx.fillStyle = owner.color; ctx.shadowBlur = 15; ctx.shadowColor = owner.color;
        ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1; ctx.stroke();
      }
    });

    // Players
    playersRef.current.forEach(p => {
      if (!p.alive) return;
      if (p.isDashing) {
         ctx.beginPath(); const angle = Math.atan2(p.vy, p.vx); ctx.moveTo(p.x, p.y);
         ctx.lineTo(p.x - Math.cos(angle) * 50, p.y - Math.sin(angle) * 50);
         ctx.strokeStyle = p.color; ctx.lineWidth = PLAYER_RADIUS * 1.5; ctx.lineCap = 'round';
         ctx.globalAlpha = 0.2; ctx.stroke(); ctx.globalAlpha = 1.0;
      }
      ctx.save(); ctx.shadowBlur = 40; ctx.shadowColor = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = p.color; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.stroke(); ctx.restore();
    });

    // UI Overlay (Countdown)
    if (countdown !== null) {
        ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(0,0,GAME_WIDTH,GAME_HEIGHT);
        ctx.fillStyle = '#fff'; ctx.font = '900 italic 240px sans-serif'; 
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(countdown.toString(), GAME_WIDTH/2, GAME_HEIGHT/2);
    }
  }, [countdown]); // RE-RUN DRAW WHEN COUNTDOWN CHANGES

  const loop = useCallback(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    update(); 
    draw(ctx);
    requestRef.current = requestAnimationFrame(loop);
  }, [draw, update]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.code === 'Space') { e.preventDefault(); handleAction(); } };
    window.addEventListener('keydown', onKey);
    requestRef.current = requestAnimationFrame(loop);
    return () => { 
        window.removeEventListener('keydown', onKey); 
        if (requestRef.current) cancelAnimationFrame(requestRef.current); 
    };
  }, [loop, handleAction]);

  return (
    <div className="relative rounded-[4rem] overflow-hidden shadow-2xl border-[12px] border-slate-900 bg-slate-950 ring-1 ring-white/10">
      <div className="absolute top-8 left-10 flex items-center gap-4 z-10 pointer-events-none">
         <div className="flex items-center gap-2 px-4 py-2 bg-black/50 backdrop-blur-md rounded-full border border-white/5">
           <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse shadow-[0_0_8px_#22c55e]" />
           <span className="text-[10px] font-black text-white/50 tracking-[0.2em] uppercase">Terminal Active</span>
         </div>
      </div>
      <canvas 
        ref={canvasRef} 
        width={GAME_WIDTH} 
        height={GAME_HEIGHT} 
        onClick={handleAction} 
        className="max-w-full max-h-[85vh] block cursor-crosshair" 
      />
    </div>
  );
};

export default OrbitGame;
