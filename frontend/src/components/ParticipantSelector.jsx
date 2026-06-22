import { Lock } from 'lucide-react';

export function ParticipantSelector({ 
  participants, 
  targetType, 
  setTargetType, 
  targetUserIds, 
  setTargetUserIds 
}) {
  const toggleUser = (userId) => {
    if (targetUserIds.includes(userId)) {
      setTargetUserIds(targetUserIds.filter(id => id !== userId));
    } else {
      setTargetUserIds([...targetUserIds, userId]);
    }
  };

  return (
    <div className="bg-ink-900 rounded-xl border border-white/[0.08] p-3 flex flex-col gap-3">
      <div className="flex items-center gap-2 text-xs text-white/60 font-medium px-1">
        <Lock size={14} className="text-cyan-400" />
        <span>Privacy & Targeting</span>
      </div>
      
      <div className="flex bg-ink-950 p-1 rounded-lg border border-white/[0.05]">
        <button 
          onClick={() => setTargetType('all')}
          className={`flex-1 text-xs py-1.5 rounded-md transition-colors ${targetType === 'all' ? 'bg-cyan-500/20 text-cyan-300' : 'text-white/40 hover:text-white/60'}`}
        >
          Everyone
        </button>
        <button 
          onClick={() => setTargetType('private')}
          className={`flex-1 text-xs py-1.5 rounded-md transition-colors ${targetType === 'private' ? 'bg-cyan-500/20 text-cyan-300' : 'text-white/40 hover:text-white/60'}`}
        >
          Selected
        </button>
      </div>

      {targetType === 'private' && (
        <div className="flex flex-col gap-1 max-h-32 overflow-y-auto custom-scrollbar">
          {participants.length === 0 ? (
            <div className="text-xs text-white/30 p-2 text-center">No other participants</div>
          ) : (
            participants.map(p => (
              <label key={p.peerId} className="flex items-center gap-2 px-2 py-1.5 hover:bg-white/[0.03] rounded-md cursor-pointer transition-colors text-sm">
                <input 
                  type="checkbox" 
                  checked={targetUserIds.includes(p.peerId)}
                  onChange={() => toggleUser(p.peerId)}
                  className="rounded border-white/20 bg-ink-950 text-cyan-500 focus:ring-cyan-500/30"
                />
                <span className="text-white/80 truncate">{p.participant?.displayName || 'Unknown'}</span>
              </label>
            ))
          )}
        </div>
      )}
    </div>
  );
}
