import React, { useState, useRef, useEffect } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { apiRequest } from '../utils/api';

export function ChatPanel({ matchId, messages, user, onOpenAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  async function handleSend(e) {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setError('');
    try {
      await apiRequest(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        body: { text: trimmed },
      });
      setText('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card" aria-label="Live fan chat">
      <div className="card-header">
        <h2 className="card-title">
          <MessageSquare size={16} color="var(--accent-ai)" aria-hidden="true" />
          Fan Chat
        </h2>
        <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
          AI-moderated • 5 msg / 10s
        </span>
      </div>

      <div className="card-body">
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <div className="chat-messages" ref={listRef} aria-live="polite">
          {messages.length === 0 ? (
            <div className="empty-state">No fan messages yet. Start the banter!</div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className="chat-msg">
                <span className="chat-author">{m.userName}</span>
                <span>{m.text}</span>
              </div>
            ))
          )}
        </div>

        <form className="chat-form" onSubmit={handleSend}>
          <input
            className="input-field"
            type="text"
            maxLength={400}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={user ? 'Cheer your team...' : 'Sign in to join fan chat'}
            aria-label="Chat message"
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={sending}
            aria-label="Send chat message"
          >
            <Send size={15} />
          </button>
        </form>
      </div>
    </section>
  );
}
