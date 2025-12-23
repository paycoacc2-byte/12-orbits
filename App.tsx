
import React, { useState, useEffect, useRef } from 'react';
import { Copy, Check, Play, UserPlus, ArrowLeft, Trophy, Sparkles, Zap, Loader2, Users } from 'lucide-react';
import { GameState, Player, COLORS, GAME_WIDTH, GAME_HEIGHT, NetworkMessage } from './types';
import OrbitGame from './components/OrbitGame';

declare const Peer: any;

const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState>('menu');
  const [roomCode, setRoomCode] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [isHost, setIsHost] = useState(false);
  const [players, setPlayers] = useState<Player[]>([]);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [winner, setWinner] = useState<Player | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  const peerRef = useRef<any>(null);
  const connectionsRef = useRef<any[]>([]);

  // Track player count for limits
  const playersCountRef = useRef(0);
  useEffect(() => {
    playersCountRef.current = players.length;
  }, [players]);

  const setupPeer = (id: string, asHost: boolean) => {
    // Initialize PeerJS
    const peer = new Peer(id);
    peerRef.current = peer;

    peer.on('open', () => {
      setIsConnecting(false);
      setGameState('lobby');
      console.log('Peer connected with ID:', id);
    });

    peer.on('disconnected', () => {
      console.log('Peer disconnected, attempting to reconnect...');
      peer.reconnect();
    });

    peer.on('connection', (conn: any) => {
      // ENFORCE 12 PLAYER LIMIT
      if (playersCountRef.current >= 12) {
        conn.on('open', () => {
          conn.send({ type: 'ROOM_FULL' });
          setTimeout(() => conn.close(), 500);
        });
        return;
      }

      connectionsRef.current.push(conn);
      
      conn.on('data', (data: any) => {
        if (data.type === 'PLAYER_JOINED') {
          setPlayers(prev => {
            const exists = prev.find(p => p.id === data.player.id);
            if (exists) return prev;
            
            const playerWithColor = { 
              ...data.player, 
              color: COLORS[prev.length % COLORS.length] 
            };
            const updated = [...prev, playerWithColor];
            
            // Sync new state to all clients
            connectionsRef.current.forEach(c => {
              if (c.open) c.send({ type: 'STATE_SYNC', players: updated, collectibles: [], orbits: [] });
            });
            return updated;
          });
        }
      });

      conn.on('close', () => {
        connectionsRef.current = connectionsRef.current.filter(c => c !== conn);
      });
    });

    peer.on('error', (err: any) => {
      console.error('Peer error:', err.type, err);
      setIsConnecting(false);
      if (err.type === 'unavailable-id') {
        alert("This Room Code is already active. Please pick another or refresh.");
      } else if (err.type === 'network') {
        // Handled by PeerJS internal retry or manual reconnect
      } else {
        alert(`Connection error: ${err.message || 'Lost connection to server.'}`);
      }
    });
  };

  const createRoom = () => {
    if (!playerName.trim()) return;
    setIsConnecting(true);
    // Generate a shorter, readable code
    const code = Math.random().toString(36).substring(2, 6).toUpperCase();
    const playerId = 'p-' + Math.random().toString(36).substring(7);
    
    setRoomCode(code);
    setIsHost(true);
    setMyPlayerId(playerId);
    
    const hostPlayer: Player = {
      id: playerId, name: playerName, color: COLORS[0],
      x: GAME_WIDTH / 2, y: GAME_HEIGHT / 2, vx: 0, vy: 0,
      inOrbit: false, orbitCenter: null, orbitAngle: 0, orbitRadius: 0,
      clockwise: true, isDashing: false, dashStartTime: 0, alive: true, score: 0, isBot: false,
    };
    
    setPlayers([hostPlayer]);
    setupPeer(code, true);
  };

  const joinRoom = () => {
    if (!playerName.trim() || !roomCode.trim()) return;
    setIsConnecting(true);
    const playerId = 'p-' + Math.random().toString(36).substring(7);
    setMyPlayerId(playerId);
    
    const peer = new Peer();
    peerRef.current = peer;

    peer.on('open', () => {
      const conn = peer.connect(roomCode);
      connectionsRef.current = [conn];

      conn.on('open', () => {
        const newPlayer: Player = {
          id: playerId, name: playerName, color: COLORS[1],
          x: GAME_WIDTH / 2, y: GAME_HEIGHT / 2, vx: 0, vy: 0,
          inOrbit: false, orbitCenter: null, orbitAngle: 0, orbitRadius: 0,
          clockwise: true, isDashing: false, dashStartTime: 0, alive: true, score: 0, isBot: false,
        };
        conn.send({ type: 'PLAYER_JOINED', player: newPlayer });
        setPlayers([newPlayer]);
        setIsConnecting(false);
        setGameState('lobby');
      });

      conn.on('data', (data: any) => {
        if (data.type === 'STATE_SYNC') {
          setPlayers(data.players);
        } else if (data.type === 'START_GAME') {
          setGameState('playing');
        } else if (data.type === 'ROOM_FULL') {
          alert("The arena is full (12/12 players).");
          setIsConnecting(false);
          setGameState('menu');
          peer.destroy();
        }
      });
      
      conn.on('error', (err: any) => {
        console.error('Join error:', err);
        setIsConnecting(false);
        alert("Failed to connect. Check the Room Code or Host connection.");
      });

      conn.on('close', () => {
        if (gameState === 'playing') {
          alert("Disconnected from Host.");
          window.location.reload();
        }
      });
    });

    peer.on('disconnected', () => peer.reconnect());
  };

  const addBot = () => {
    if (players.length >= 12) return;
    const botId = 'bot-' + Math.random().toString(36).substring(7);
    const names = ["Alpha", "Zeta", "Omega", "Nova", "Flux", "Echo", "Void", "Drift", "Pulse"];
    const newBot: Player = {
      id: botId, name: names[players.length % names.length], color: COLORS[players.length % COLORS.length],
      x: GAME_WIDTH / 2, y: GAME_HEIGHT / 2, vx: 0, vy: 0, inOrbit: false, orbitCenter: null,
      orbitAngle: 0, orbitRadius: 0, clockwise: Math.random() > 0.5, isDashing: false,
      dashStartTime: 0, alive: true, score: 0, isBot: true,
    };
    const updated = [...players, newBot];
    setPlayers(updated);
    connectionsRef.current.forEach(c => {
      if (c.open) c.send({ type: 'STATE_SYNC', players: updated, collectibles: [], orbits: [] });
    });
  };

  const startGame = () => {
    connectionsRef.current.forEach(c => {
      if (c.open) c.send({ type: 'START_GAME' });
    });
    setGameState('playing');
  };

  const onGameOver = (player: Player | null) => {
    setWinner(player);
    setGameState('gameover');
  };

  return (
    <div className="min-h-screen bg-black flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 z-0">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-purple-900/20 blur-[120px] rounded-full animate-pulse" />
        <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-20 brightness-50" />
      </div>

      <div className="relative z-10 w-full flex items-center justify-center">
        {gameState === 'menu' && (
          <div className="w-full max-w-md">
            <div className="text-center mb-12">
              <h1 className="text-6xl font-black italic tracking-tighter text-white mb-2 drop-shadow-2xl">
                12<span className="text-purple-500 text-7xl font-light not-italic">-</span>ORBITS
              </h1>
              <p className="text-white/40 text-[10px] uppercase font-bold tracking-[0.3em]">Online Arena Survival</p>
            </div>

            <div className="bg-white/5 backdrop-blur-xl border border-white/10 p-8 rounded-[2.5rem] shadow-2xl space-y-6">
              <input
                type="text" placeholder="Callsign" value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                className="w-full bg-white/5 border border-white/10 text-white px-6 py-4 rounded-2xl focus:border-purple-500 outline-none transition-all font-bold"
              />
              <button
                onClick={createRoom} disabled={!playerName.trim() || isConnecting}
                className="w-full bg-white text-black font-black py-5 rounded-2xl flex items-center justify-center gap-3 transition-all hover:bg-white/90 active:scale-95 disabled:opacity-50"
              >
                {isConnecting ? <Loader2 className="animate-spin w-6 h-6" /> : <Play className="fill-current w-5 h-5" />}
                INITIALIZE SESSION
              </button>
              <div className="flex items-center gap-4">
                <input
                  type="text" placeholder="CODE" value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  className="flex-1 bg-white/5 border border-white/10 text-white px-6 py-4 rounded-2xl font-mono text-center tracking-widest text-xl"
                />
                <button onClick={joinRoom} disabled={isConnecting} className="p-5 bg-blue-600 hover:bg-blue-500 text-white rounded-2xl transition-all">
                  <UserPlus />
                </button>
              </div>
            </div>
          </div>
        )}

        {gameState === 'lobby' && (
          <div className="w-full max-w-lg bg-white/5 backdrop-blur-3xl border border-white/10 p-10 rounded-[3rem] shadow-2xl">
            <div className="flex items-center justify-between mb-8">
              <div className="bg-black/40 p-5 rounded-[2rem] flex-1 flex items-center justify-between mr-4 border border-white/5">
                <div>
                  <p className="text-[9px] text-white/30 tracking-[0.2em] mb-1 uppercase font-black">Uplink Token</p>
                  <p className="text-3xl font-mono text-purple-400 font-black tracking-widest">{roomCode}</p>
                </div>
                <button onClick={() => { navigator.clipboard.writeText(roomCode); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="p-4 bg-white/5 rounded-2xl hover:bg-white/10 transition-all">
                  {copied ? <Check className="text-green-400" /> : <Copy className="text-white w-5 h-5" />}
                </button>
              </div>
              <div className="bg-white/5 px-6 py-5 rounded-[2rem] border border-white/5 text-center min-w-[100px]">
                 <p className="text-[9px] text-white/30 tracking-[0.2em] mb-1 uppercase font-black">Cap</p>
                 <p className="text-xl font-black text-white">{players.length}/12</p>
              </div>
            </div>

            <div className="space-y-2 mb-10 max-h-[350px] overflow-y-auto custom-scrollbar pr-2">
              {players.map((p) => (
                <div key={p.id} className="flex items-center gap-4 bg-white/5 p-4 rounded-2xl border border-white/5 transition-all">
                  <div className="w-4 h-4 rounded-full" style={{ backgroundColor: p.color, boxShadow: `0 0 15px ${p.color}` }} />
                  <span className="text-white font-bold flex-1 text-lg">{p.name} {p.id === myPlayerId && <span className="text-white/20 ml-2 text-xs">(YOU)</span>}</span>
                  {p.isBot && <span className="text-[9px] font-black text-white/20 uppercase tracking-widest bg-white/5 px-2 py-1 rounded-md">Bot</span>}
                </div>
              ))}
              {Array.from({ length: Math.max(0, 12 - players.length) }).map((_, i) => (
                <div key={`empty-${i}`} className="h-14 border border-dashed border-white/5 rounded-2xl flex items-center justify-center opacity-30">
                  <span className="text-white/20 text-[10px] uppercase font-black tracking-widest">Available Slot</span>
                </div>
              ))}
            </div>

            {isHost ? (
              <div className="grid grid-cols-1 gap-4">
                <button 
                  onClick={addBot} 
                  disabled={players.length >= 12}
                  className="w-full bg-white/5 hover:bg-white/10 text-white font-black py-4 rounded-2xl border border-white/10 transition-all disabled:opacity-20"
                >
                  DEPLOY AI UNIT
                </button>
                <button onClick={startGame} className="w-full bg-purple-600 hover:bg-purple-500 text-white font-black py-6 rounded-3xl text-lg italic tracking-tighter shadow-2xl transition-all active:scale-95">
                  IGNITE ARENA
                </button>
              </div>
            ) : (
              <div className="text-center py-8 bg-white/5 rounded-[2.5rem] border border-dashed border-white/10 animate-pulse">
                <p className="text-white/20 text-sm font-black tracking-widest uppercase">Waiting for host to launch...</p>
              </div>
            )}
          </div>
        )}

        {gameState === 'playing' && (
          <OrbitGame initialPlayers={players} myPlayerId={myPlayerId!} onGameOver={onGameOver} isHost={isHost} connections={connectionsRef.current} />
        )}

        {gameState === 'gameover' && (
          <div className="w-full max-w-md bg-white/5 backdrop-blur-3xl p-12 rounded-[4rem] text-center border border-white/10 shadow-2xl">
            <Trophy className="w-24 h-24 text-yellow-400 mx-auto mb-8 drop-shadow-[0_0_15px_rgba(250,204,21,0.5)]" />
            <h2 className="text-5xl font-black text-white italic mb-4">MATCH OVER</h2>
            <div className="mb-10 p-8 bg-black/40 rounded-[2.5rem] border border-white/5">
               <p className="text-[10px] text-white/30 uppercase tracking-[0.2em] font-black mb-3">Supreme Victor</p>
               <p className="text-4xl text-purple-400 font-black italic tracking-tighter">{winner?.name || "REDACTED"}</p>
            </div>
            <button onClick={() => window.location.reload()} className="w-full bg-white text-black font-black py-6 rounded-3xl italic text-lg hover:scale-105 transition-all">
              RETURN TO BASE
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default App;
