import React, { useState } from 'react';
import { Mic, MicOff, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../utils/api';

const QUICK_PROMPTS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'What is the current score and run rate?',
  'Who is batting right now?',
];

export function AskMatchPanel({ matchId, isModal = false, onClose }) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');

  const SpeechRecognition =
    typeof window !== 'undefined' &&
    (window.SpeechRecognition || window.webkitSpeechRecognition);

  async function submitQuestion(qText) {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: { question: trimmed },
      });
      setHistory((prev) => [...prev, { q: trimmed, a: data.answer }]);
      setQuestion('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleVoice() {
    if (!SpeechRecognition) {
      setError('Voice input is not supported in this browser.');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    setListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setQuestion(transcript);
      if (transcript) submitQuestion(transcript);
    };
    recognition.onerror = () => {
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  }

  const content = (
    <div className={isModal ? 'modal-card' : 'card'}>
      <div className="card-header">
        <h2 className="card-title">
          <Sparkles size={16} color="var(--accent-ai)" aria-hidden="true" />
          Ask the Match (Grounded AI)
        </h2>
        {isModal && (
          <button type="button" className="btn" onClick={onClose} aria-label="Close Ask AI">
            <X size={16} />
          </button>
        )}
      </div>

      <div className="card-body">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp}
              type="button"
              className="btn"
              style={{ fontSize: '0.72rem', padding: '4px 8px' }}
              onClick={() => submitQuestion(qp)}
              disabled={loading}
            >
              {qp}
            </button>
          ))}
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        {history.length > 0 && (
          <div className="chat-messages" style={{ maxHeight: 220 }}>
            {history.map((item, idx) => (
              <div key={idx} className="chat-msg">
                <div style={{ fontWeight: 700, color: 'var(--accent-ai)', marginBottom: 3 }}>
                  Q: {item.q}
                </div>
                <div style={{ lineHeight: 1.45 }}>{item.a}</div>
              </div>
            ))}
          </div>
        )}

        <form
          className="chat-form"
          onSubmit={(e) => {
            e.preventDefault();
            submitQuestion(question);
          }}
        >
          <input
            className="input-field"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about scores, batters, bowlers..."
            aria-label="Ask a question about the match"
          />
          {SpeechRecognition && (
            <button
              type="button"
              className="btn"
              onClick={handleVoice}
              disabled={loading || listening}
              aria-label="Voice ask"
              title="Voice Ask the Match"
            >
              {listening ? <MicOff size={15} color="var(--accent-wicket)" /> : <Mic size={15} />}
            </button>
          )}
          <button type="submit" className="btn btn-ai" disabled={loading}>
            {loading ? '...' : 'Ask'}
          </button>
        </form>
      </div>
    </div>
  );

  if (isModal) {
    return (
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Ask the Match">
        {content}
      </div>
    );
  }
  return content;
}
