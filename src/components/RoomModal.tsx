import { useState, type FormEvent } from 'react';
import { Lock, RefreshCw, Server, Users, X } from 'lucide-react';
import { generateRoomId, getDefaultSignalingUrl, sanitizeRoomId } from '../lib/identity';

interface RoomModalProps {
  currentRoomId: string;
  currentSignalingUrl: string;
  currentPassword: string;
  onApply: (next: { roomId: string; signalingUrl: string; password: string }) => void;
  onClose: () => void;
}

export function RoomModal({
  currentRoomId,
  currentSignalingUrl,
  currentPassword,
  onApply,
  onClose,
}: RoomModalProps) {
  const [roomId, setRoomId] = useState(currentRoomId);
  const [signalingUrl, setSignalingUrl] = useState(currentSignalingUrl);
  const [password, setPassword] = useState(currentPassword);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onApply({
      roomId: sanitizeRoomId(roomId),
      signalingUrl: signalingUrl.trim() || getDefaultSignalingUrl(),
      password: password.trim(),
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Room Settings">
      <div className="modal-card">
        <div className="modal-header">
          <h2>Room & WebRTC Settings</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>
        <form className="modal-form" onSubmit={handleSubmit}>
          <label className="field-label">
            <span className="field-title">
              <Users size={14} /> Room ID
            </span>
            <div className="input-with-btn">
              <input
                className="modal-input"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setRoomId(generateRoomId())}
              >
                <RefreshCw size={13} /> New
              </button>
            </div>
          </label>

          <label className="field-label">
            <span className="field-title">
              <Lock size={14} /> Passphrase (Optional E2EE)
            </span>
            <input
              type="password"
              className="modal-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Leave blank for open room"
            />
          </label>

          <label className="field-label">
            <span className="field-title">
              <Server size={14} /> Signaling Server (WebSocket)
            </span>
            <div className="input-with-btn">
              <input
                className="modal-input"
                value={signalingUrl}
                onChange={(e) => setSignalingUrl(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSignalingUrl(getDefaultSignalingUrl())}
              >
                Default
              </button>
            </div>
          </label>

          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Connect Room
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

