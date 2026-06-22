import React, { useState, useEffect, useRef } from 'react';
import { encryptData, decryptData } from '../lib/e2eeData';

export function Chat({ roomId, cryptoKey, peerId, socket, targetType, targetUserIds, isSyncHost }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    if (!cryptoKey) return;

    const handleMessage = async ({ from, isPrivate, encryptedPayload }) => {
      const data = await decryptData(cryptoKey, encryptedPayload);
      if (data) {
        if (data.type === 'chat-sync') {
          setMessages(data.messages);
        } else {
          setMessages(prev => [...prev, { from, text: data.text, isPrivate }]);
        }
      }
    };

    // Replace the old video-offer relay with a custom relay mechanism on the backend, 
    // or just assume we have a 'room-message' event we need to add to backend.
    socket.on('room-message', handleMessage);

    return () => {
      socket.off('room-message', handleMessage);
    };
  }, [cryptoKey]);

  useEffect(() => {
    if (!socket || !isSyncHost || !cryptoKey) return;
    
    const onPeerJoined = async ({ participant }) => {
      if (messages.length === 0) return;
      const encryptedPayload = await encryptData(cryptoKey, { type: 'chat-sync', messages });
      socket.emit('room-message', { 
        roomId, 
        targetType: 'private', 
        targetUserIds: [participant.peerId], 
        encryptedPayload 
      });
    };

    socket.on('peer-joined', onPeerJoined);
    return () => socket.off('peer-joined', onPeerJoined);
  }, [socket, isSyncHost, cryptoKey, messages, roomId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const send = async (e) => {
    e.preventDefault();
    if (!input.trim() || !cryptoKey) return;

    const encryptedPayload = await encryptData(cryptoKey, { text: input });
    socket.emit('room-message', { roomId, targetType, targetUserIds, encryptedPayload });
    
    setMessages(prev => [...prev, { from: 'You', text: input, isPrivate: targetType === 'private' }]);
    setInput('');
  };

  return (
    <div className="flex flex-col h-full bg-gray-900 border-l border-gray-800 w-80">
      <div className="p-4 border-b border-gray-800 font-semibold text-white">Encrypted Chat</div>
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((m, i) => (
          <div key={i} className={`flex flex-col ${m.from === 'You' ? 'items-end' : 'items-start'}`}>
            <span className="text-xs text-gray-400 mb-1">
              {m.from} {m.isPrivate && <span className="text-cyan-400 ml-1">(Private)</span>}
            </span>
            <div className={`px-3 py-2 rounded-lg max-w-[85%] text-sm ${
              m.from === 'You' ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-200'
            } ${m.isPrivate ? 'border border-cyan-500/50' : ''}`}>
              {m.text}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form onSubmit={send} className="p-3 border-t border-gray-800 relative">
        {targetType === 'private' && (
          <div className="absolute -top-6 left-3 text-[10px] uppercase font-bold text-cyan-400 bg-gray-900 px-2 rounded-t-md">
            Private Message Mode
          </div>
        )}
        <input 
          type="text" 
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder={targetType === 'private' ? "Secure private message..." : "Secure message..."}
          className={`w-full px-3 py-2 bg-gray-950 border rounded-lg text-white focus:outline-none transition-colors ${
            targetType === 'private' ? 'border-cyan-500/50 focus:border-cyan-400' : 'border-gray-700 focus:border-blue-500'
          }`}
        />
      </form>
    </div>
  );
}
