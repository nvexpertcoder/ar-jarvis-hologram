import React, { useEffect, useRef, useState } from 'react';
import * as handPoseDetection from '@tensorflow-models/hand-pose-detection';
import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-webgl';
import { Trash2, PenTool, Eraser, Sparkles, Hand, MousePointer2 } from 'lucide-react';

const COLORS = [
  { name: 'Cyan', hex: '#00f2ff' },
  { name: 'Red', hex: '#ff003c' },
  { name: 'Green', hex: '#00ff9f' },
  { name: 'Yellow', hex: '#fefe33' },
  { name: 'Purple', hex: '#bc13fe' },
  { name: 'White', hex: '#ffffff' },
];

export default function AirDraw() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const detectorRef = useRef(null);
  
  // High-frequency state kept in Refs to avoid React re-renders (Performance)
  const drawState = useRef({
    isDrawing: false,
    lastX: 0,
    lastY: 0,
    color: '#00f2ff',
    size: 8,
    glow: true,
    mode: 'idle' // 'draw', 'erase', 'move', 'idle'
  });

  const [uiMode, setUiMode] = useState('idle');
  const [config, setConfig] = useState({ color: '#00f2ff', size: 8, glow: true });

  useEffect(() => {
    const initApp = async () => {
      await tf.ready();
      const model = handPoseDetection.SupportedModels.MediaPipeHands;
      const detectorConfig = {
        runtime: 'mediapipe',
        solutionPath: `https://cdn.jsdelivr.net/npm/@mediapipe/hands`,
        modelType: 'full',
      };
      detectorRef.current = await handPoseDetection.createDetector(model, detectorConfig);
      
      setupCamera();
    };

    const setupCamera = async () => {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: window.innerWidth, height: window.innerHeight },
        audio: false,
      });
      videoRef.current.srcObject = stream;
      videoRef.current.onloadedmetadata = () => {
        requestAnimationFrame(predictionLoop);
      };
    };

    initApp();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleResize = () => {
    if (canvasRef.current) {
      canvasRef.current.width = window.innerWidth;
      canvasRef.current.height = window.innerHeight;
    }
  };

  const getGesture = (hand) => {
    const landmarks = hand.keypoints;
    const thumbTip = landmarks[4];
    const indexTip = landmarks[8];
    const middleTip = landmarks[12];
    const ringTip = landmarks[16];
    const pinkyTip = landmarks[20];

    // Distance helpers
    const dist = (p1, p2) => Math.sqrt((p1.x - p2.x)**2 + (p1.y - p2.y)**2);
    
    // 1. Pinch (Move Mode): Thumb and Index touching
    if (dist(thumbTip, indexTip) < 35) return 'move';

    // 2. Open Palm (Eraser): All fingers extended
    const fingersUp = [8, 12, 16, 20].filter(i => landmarks[i].y < landmarks[i-2].y).length;
    if (fingersUp >= 3) return 'erase';

    // 3. Index Pointing (Draw Mode)
    if (indexTip.y < landmarks[6].y && middleTip.y > landmarks[10].y) return 'draw';

    // 4. Closed Fist (Idle)
    return 'idle';
  };

  const predictionLoop = async () => {
    if (detectorRef.current && videoRef.current) {
      const hands = await detectorRef.current.estimateHands(videoRef.current, { flipHorizontal: true });
      const ctx = canvasRef.current.getContext('2d');

      if (hands && hands.length > 0) {
        const hand = hands[0];
        const gesture = getGesture(hand);
        const indexTip = hand.keypoints[8];

        if (gesture !== drawState.current.mode) {
          drawState.current.mode = gesture;
          setUiMode(gesture);
        }

        if (gesture === 'draw' || gesture === 'erase') {
          ctx.beginPath();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          
          if (gesture === 'erase') {
            ctx.globalCompositeOperation = 'destination-out';
            ctx.lineWidth = drawState.current.size * 3;
          } else {
            ctx.globalCompositeOperation = 'source-over';
            ctx.lineWidth = drawState.current.size;
            ctx.strokeStyle = drawState.current.color;
            if (drawState.current.glow) {
              ctx.shadowBlur = 15;
              ctx.shadowColor = drawState.current.color;
            } else {
              ctx.shadowBlur = 0;
            }
          }

          if (drawState.current.isDrawing) {
            ctx.moveTo(drawState.current.lastX, drawState.current.lastY);
            ctx.lineTo(indexTip.x, indexTip.y);
            ctx.stroke();
          }

          drawState.current.lastX = indexTip.x;
          drawState.current.lastY = indexTip.y;
          drawState.current.isDrawing = true;
        } else {
          drawState.current.isDrawing = false;
        }
      }
    }
    requestAnimationFrame(predictionLoop);
  };

  const clearCanvas = () => {
    const ctx = canvasRef.current.getContext('2d');
    ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-black">
      {/* Video Stream (Mirrored) */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="absolute inset-0 w-full h-full object-cover scale-x-[-1]"
      />

      {/* AR Canvas Overlay */}
      <canvas
        ref={canvasRef}
        width={window.innerWidth}
        height={window.innerHeight}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      {/* UI Controls */}
      <div className="absolute top-8 left-8 z-50 flex flex-col gap-6">
        <div className="glass p-6 rounded-[2rem] w-72 flex flex-col gap-6">
          <div className="flex items-center gap-3">
            <div className="bg-cyan-500/20 p-2 rounded-xl">
              <Sparkles className="text-cyan-400" size={24} />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-white/90">Vision Canvas</h1>
          </div>

          {/* Color Picker */}
          <div>
            <p className="text-[10px] uppercase tracking-[0.2em] text-gray-400 font-bold mb-3">Palette</p>
            <div className="grid grid-cols-6 gap-2">
              {COLORS.map((c) => (
                <button
                  key={c.hex}
                  onClick={() => {
                    drawState.current.color = c.hex;
                    setConfig({ ...config, color: c.hex });
                  }}
                  className={`w-8 h-8 rounded-full border-2 transition-all duration-300 ${config.color === c.hex ? 'border-white scale-110 shadow-[0_0_15px_rgba(255,255,255,0.5)]' : 'border-transparent opacity-60'}`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </div>

          {/* Thickness Slider */}
          <div>
            <div className="flex justify-between mb-2">
              <p className="text-[10px] uppercase tracking-[0.2em] text-gray-400 font-bold">Brush Size</p>
              <span className="text-xs font-mono text-cyan-400">{config.size}px</span>
            </div>
            <input
              type="range"
              min="2"
              max="20"
              value={config.size}
              onChange={(e) => {
                const val = parseInt(e.target.value);
                drawState.current.size = val;
                setConfig({ ...config, size: val });
              }}
              className="w-full accent-cyan-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
            />
          </div>

          {/* Glow Toggle */}
          <button
            onClick={() => {
              drawState.current.glow = !drawState.current.glow;
              setConfig({ ...config, glow: !config.glow });
            }}
            className={`flex items-center justify-between p-3 rounded-xl transition-all ${config.glow ? 'bg-cyan-500/20 text-cyan-300' : 'bg-white/5 text-gray-500'}`}
          >
            <span className="text-xs font-bold uppercase tracking-wider">Neon Glow</span>
            <div className={`w-8 h-4 rounded-full relative transition-colors ${config.glow ? 'bg-cyan-500' : 'bg-gray-700'}`}>
              <div className={`absolute top-1 w-2 h-2 bg-white rounded-full transition-all ${config.glow ? 'left-5' : 'left-1'}`} />
            </div>
          </button>

          <button
            onClick={clearCanvas}
            className="flex items-center justify-center gap-2 w-full py-3 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 rounded-xl transition-all font-bold text-xs uppercase tracking-widest"
          >
            <Trash2 size={16} /> Clear Scene
          </button>
        </div>

        {/* Gesture Status Card */}
        <div className="glass px-6 py-4 rounded-2xl flex items-center gap-4 border-l-4 border-l-cyan-500">
           {uiMode === 'draw' && <PenTool className="text-cyan-400 animate-pulse" size={20} />}
           {uiMode === 'erase' && <Eraser className="text-red-400 animate-pulse" size={20} />}
           {uiMode === 'move' && <MousePointer2 className="text-yellow-400 animate-bounce" size={20} />}
           {uiMode === 'idle' && <Hand className="text-gray-400" size={20} />}
           <div className="flex flex-col">
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-tighter">System Mode</span>
              <span className="text-sm font-bold text-white uppercase tracking-widest">{uiMode}</span>
           </div>
        </div>
      </div>

      {/* Footer Branding */}
      <div className="absolute bottom-8 right-8 text-white/20 font-black italic tracking-tighter text-4xl pointer-events-none">
        AIR.DRW
      </div>
    </div>
  );
}