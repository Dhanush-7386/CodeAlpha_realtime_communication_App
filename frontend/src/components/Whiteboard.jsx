import React, { useRef, useEffect, useState } from 'react';
import { encryptData, decryptData } from '../lib/e2eeData';
import { Trash2 } from 'lucide-react';

export function Whiteboard({ roomId, cryptoKey, socket, targetType, targetUserIds, isSyncHost }) {
  const canvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [color, setColor] = useState('#3b82f6');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const ctxRef = useRef(null);
  
  const strokesBuffer = useRef([]);
  const emitInterval = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    // Set internal canvas resolution to match display size only once
    if (!ctxRef.current) {
      const rect = canvas.parentElement.getBoundingClientRect();
      canvas.width = rect.width;
      canvas.height = rect.height;
      
      const ctx = canvas.getContext('2d');
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctxRef.current = ctx;
    }

    const handleDraw = async ({ encryptedPayload }) => {
      if (!cryptoKey) return;
      const data = await decryptData(cryptoKey, encryptedPayload);
      if (!data) return;

      if (data.type === 'draw-batch') {
        data.batch.forEach(stroke => {
          drawLine(stroke.x0, stroke.y0, stroke.x1, stroke.y1, stroke.color, stroke.width, false);
        });
      } else if (data.type === 'clear') {
        clearCanvasLocal();
      } else if (data.type === 'board-sync') {
        const img = new Image();
        img.onload = () => {
          ctxRef.current.clearRect(0, 0, canvas.width, canvas.height);
          ctxRef.current.drawImage(img, 0, 0);
        };
        img.src = data.image;
      }
    };

    socket.on('room-draw', handleDraw);
    return () => socket.off('room-draw', handleDraw);
  }, [cryptoKey, socket]);

  // Sync state to newly joined peers if we are the host
  useEffect(() => {
    if (!socket || !isSyncHost || !cryptoKey) return;
    
    const onPeerJoined = async ({ participant }) => {
      if (!canvasRef.current) return;
      const image = canvasRef.current.toDataURL('image/png');
      
      const encryptedPayload = await encryptData(cryptoKey, { type: 'board-sync', image });
      socket.emit('room-draw', { 
        roomId, 
        targetType: 'private', 
        targetUserIds: [participant.peerId], 
        encryptedPayload 
      });
    };

    socket.on('peer-joined', onPeerJoined);
    return () => socket.off('peer-joined', onPeerJoined);
  }, [socket, isSyncHost, cryptoKey, roomId]);

  // Batching emitter to prevent overwhelming the socket
  useEffect(() => {
    emitInterval.current = setInterval(async () => {
      if (strokesBuffer.current.length > 0 && cryptoKey) {
        const batch = [...strokesBuffer.current];
        strokesBuffer.current = [];
        const encryptedPayload = await encryptData(cryptoKey, { type: 'draw-batch', batch });
        socket.emit('room-draw', { roomId, targetType, targetUserIds, encryptedPayload });
      }
    }, 50); // 20 times a second max
    return () => clearInterval(emitInterval.current);
  }, [cryptoKey, roomId, targetType, targetUserIds, socket]);

  const drawLine = (x0, y0, x1, y1, strokeColor, lineWidth, emit = true) => {
    if (!ctxRef.current) return;
    const ctx = ctxRef.current;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.closePath();

    if (emit) {
      strokesBuffer.current.push({ x0, y0, x1, y1, color: strokeColor, width: lineWidth });
    }
  };

  const clearCanvasLocal = () => {
    if (!ctxRef.current || !canvasRef.current) return;
    ctxRef.current.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
  };

  const clearCanvas = async () => {
    clearCanvasLocal();
    if (cryptoKey) {
      const encryptedPayload = await encryptData(cryptoKey, { type: 'clear' });
      socket.emit('room-draw', { roomId, targetType, targetUserIds, encryptedPayload });
    }
  };

  const startDrawing = ({ nativeEvent }) => {
    setIsDrawing(true);
    const { offsetX, offsetY } = nativeEvent;
    if (ctxRef.current) {
      ctxRef.current.lastX = offsetX;
      ctxRef.current.lastY = offsetY;
    }
  };

  const draw = ({ nativeEvent }) => {
    if (!isDrawing || !ctxRef.current) return;
    const { offsetX, offsetY } = nativeEvent;
    drawLine(ctxRef.current.lastX, ctxRef.current.lastY, offsetX, offsetY, color, strokeWidth, true);
    ctxRef.current.lastX = offsetX;
    ctxRef.current.lastY = offsetY;
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const colors = ['#ffffff', '#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6'];

  return (
    <div className="flex-1 w-full h-full bg-ink-900 rounded-xl overflow-hidden border border-white/[0.08] relative flex flex-col">
      <div className="h-12 bg-ink-950 border-b border-white/[0.08] px-4 flex items-center justify-between shrink-0">
        <div className="text-sm font-medium text-white/80">Collaborative Board</div>
        <div className="flex items-center gap-4">
          <div className="flex gap-1.5">
            {colors.map(c => (
              <button
                key={c}
                onClick={() => setColor(c)}
                className={`w-6 h-6 rounded-full border-2 transition-all ${color === c ? 'border-white scale-110' : 'border-transparent opacity-60 hover:opacity-100'}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <div className="h-4 w-px bg-white/10" />
          <button 
            onClick={clearCanvas}
            className="text-white/40 hover:text-red-400 transition-colors p-1.5"
            title="Clear Board"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>
      
      {targetType === 'private' && (
        <div className="absolute top-14 left-4 z-10 text-[10px] uppercase font-bold text-cyan-400 bg-ink-950 px-2 py-0.5 rounded border border-cyan-500/20 shadow-lg pointer-events-none">
          Private Drawing Mode
        </div>
      )}

      <div className="flex-1 relative cursor-crosshair touch-none">
        <canvas
          ref={canvasRef}
          onMouseDown={startDrawing}
          onMouseMove={draw}
          onMouseUp={stopDrawing}
          onMouseOut={stopDrawing}
          className="absolute inset-0 w-full h-full"
        />
      </div>
    </div>
  );
}
