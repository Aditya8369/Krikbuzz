import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Activity, MessageSquare, Sparkles, Target } from 'lucide-react';
import {
  apiRequest,
  clearAuth,
  getOfflineMatchSnapshot,
  getStoredAuth,
  saveAuth,
  saveOfflineMatchSnapshot,
} from './utils/api';
import { createMatchSocket } from './utils/ws';
import { Header } from './components/Header';
import { Scoreboard } from './components/Scoreboard';
import { CommentaryFeed } from './components/CommentaryFeed';
import { PredictionsPanel } from './components/PredictionsPanel';
import { ChatPanel } from './components/ChatPanel';
import { AskMatchPanel } from './components/AskMatchPanel';
import { AuthModal } from './components/AuthModal';

export default function App() {
  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState('demo');
  const [scorecard, setScorecard] = useState(null);
  const [balls, setBalls] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [wsStatus, setWsStatus] = useState('connecting');
  const [auth, setAuth] = useState(() => getStoredAuth());
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showAskModal, setShowAskModal] = useState(false);
  const [mobileTab, setMobileTab] = useState('live');
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [loadError, setLoadError] = useState('');

  const lastSeqRef = useRef(0);
  const notificationsRef = useRef(false);
  notificationsRef.current = notificationsEnabled;

  const loadMatchData = useCallback(
    async (matchId, currentAuth) => {
      setLoadError('');
      try {
        const [matchesRes, matchRes, ballsRes, chatRes, lbRes] = await Promise.all([
          apiRequest('/api/matches'),
          apiRequest(`/api/matches/${matchId}`),
          apiRequest(`/api/matches/${matchId}/balls?since=0`),
          apiRequest(`/api/matches/${matchId}/chat`),
          apiRequest(`/api/matches/${matchId}/leaderboard`),
        ]);

        setMatches(matchesRes.matches || []);
        setScorecard(matchRes.scorecard);
        setSummaries(matchRes.summaries || []);
        const loadedBalls = ballsRes.balls || [];
        setBalls(loadedBalls);
        lastSeqRef.current = loadedBalls.length > 0 ? loadedBalls[loadedBalls.length - 1].seq : 0;
        setChatMessages(chatRes.messages || []);
        setLeaderboard(lbRes.leaderboard || []);

        saveOfflineMatchSnapshot(matchId, {
          matches: matchesRes.matches || [],
          scorecard: matchRes.scorecard,
          balls: loadedBalls,
          summaries: matchRes.summaries || [],
        });

        if (currentAuth?.token) {
          try {
            const predRes = await apiRequest(`/api/matches/${matchId}/predictions`, {
              token: currentAuth.token,
            });
            setMyPredictions(predRes.predictions || []);
          } catch (predErr) {
            if (predErr.status === 401) {
              clearAuth();
              setAuth({ token: null, user: null });
              setMyPredictions([]);
            } else {
              throw predErr;
            }
          }
        } else {
          setMyPredictions([]);
        }
      } catch (err) {
        const cached = getOfflineMatchSnapshot(matchId);
        if (cached) {
          setMatches(cached.matches || []);
          setScorecard(cached.scorecard || null);
          setBalls(cached.balls || []);
          setSummaries(cached.summaries || []);
          setLoadError('Offline mode: showing cached scorecard.');
        } else {
          setLoadError(err.message || 'Failed to load match data.');
        }
      }
    },
    []
  );

  useEffect(() => {
    loadMatchData(selectedMatchId, auth);
  }, [selectedMatchId, auth, loadMatchData]);

  useEffect(() => {
    const socket = createMatchSocket({
      matchId: selectedMatchId,
      getLastSeq: () => lastSeqRef.current,
      onStatus: setWsStatus,
      onEvent: (event) => {
        if (event.type === 'ball' && event.ball) {
          const newBall = event.ball;
          if (newBall.seq > lastSeqRef.current) {
            lastSeqRef.current = newBall.seq;
          }
          setBalls((prev) => {
            if (prev.some((b) => b.seq === newBall.seq)) return prev;
            const next = [...prev, newBall];
            return next.slice(-260);
          });
          if (event.scorecard) {
            setScorecard(event.scorecard);
            saveOfflineMatchSnapshot(selectedMatchId, {
              matches,
              scorecard: event.scorecard,
              balls: [newBall],
              summaries,
            });
          }
          if (
            newBall.is_wicket &&
            notificationsRef.current &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            new Notification('WICKET! Krikbuzz Live', {
              body: `${newBall.dismissed_player || newBall.batsman} is out (${newBall.wicket_type || 'out'})!`,
              icon: '/icon.svg',
            });
          }
        } else if (event.type === 'commentary') {
          setBalls((prev) =>
            prev.map((b) => (b.seq === event.seq ? { ...b, commentary: event.commentary } : b))
          );
        } else if (event.type === 'chat' && event.message) {
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === event.message.id)) return prev;
            return [...prev, event.message].slice(-60);
          });
        } else if (event.type === 'prediction_scored') {
          if (event.leaderboard) {
            setLeaderboard(event.leaderboard);
          }
          if (auth?.token) {
            apiRequest(`/api/matches/${selectedMatchId}/predictions`, { token: auth.token })
              .then((res) => setMyPredictions(res.predictions || []))
              .catch(() => {});
          }
        } else if (event.type === 'innings_summary' && event.summary) {
          setSummaries((prev) => {
            const filtered = prev.filter((s) => s.innings !== event.innings);
            return [...filtered, { innings: event.innings, ...event.summary }];
          });
        }
      },
    });

    return () => socket.close();
  }, [selectedMatchId, auth?.token]);

  async function handleToggleNotifications() {
    if (typeof Notification === 'undefined') return;
    if (!notificationsEnabled) {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        setNotificationsEnabled(true);
      }
    } else {
      setNotificationsEnabled(false);
    }
  }

  async function handleSimulateBall() {
    try {
      await apiRequest(`/api/matches/${selectedMatchId}/simulate`, {
        method: 'POST',
        body: {},
      });
    } catch (err) {
      setLoadError(err.message);
    }
  }

  return (
    <div className="app-shell">
      <Header
        matches={matches}
        selectedMatchId={selectedMatchId}
        onSelectMatch={(id) => {
          lastSeqRef.current = 0;
          setSelectedMatchId(id);
        }}
        wsStatus={wsStatus}
        user={auth.user}
        onOpenAuth={() => setShowAuthModal(true)}
        onLogout={() => {
          clearAuth();
          setAuth({ token: null, user: null });
        }}
        notificationsEnabled={notificationsEnabled}
        onToggleNotifications={handleToggleNotifications}
        onOpenAsk={() => setShowAskModal(true)}
        onSimulateBall={handleSimulateBall}
      />

      {loadError && (
        <div className="alert alert-error" role="status">
          {loadError}
        </div>
      )}

      <main className="main-grid">
        <div>
          <Scoreboard scorecard={scorecard} summaries={summaries} />
          <div className={mobileTab === 'live' ? '' : 'hide-mobile'}>
            <CommentaryFeed balls={balls} scorecard={scorecard} />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className={mobileTab === 'predict' ? '' : 'hide-mobile'}>
            <PredictionsPanel
              matchId={selectedMatchId}
              scorecard={scorecard}
              user={auth.user}
              myPredictions={myPredictions}
              leaderboard={leaderboard}
              onPredicted={(pred) => setMyPredictions((prev) => [pred, ...prev])}
              onOpenAuth={() => setShowAuthModal(true)}
            />
          </div>

          <div className={mobileTab === 'chat' ? '' : 'hide-mobile'}>
            <ChatPanel
              matchId={selectedMatchId}
              messages={chatMessages}
              user={auth.user}
              onOpenAuth={() => setShowAuthModal(true)}
            />
          </div>

          <div className={mobileTab === 'ask' ? '' : 'hide-mobile'}>
            <AskMatchPanel matchId={selectedMatchId} />
          </div>
        </div>
      </main>

      <nav className="mobile-nav" aria-label="Mobile sections">
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'live' ? 'active' : ''}`}
          onClick={() => setMobileTab('live')}
        >
          <Activity size={18} />
          Live
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'predict' ? 'active' : ''}`}
          onClick={() => setMobileTab('predict')}
        >
          <Target size={18} />
          Predict
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'chat' ? 'active' : ''}`}
          onClick={() => setMobileTab('chat')}
        >
          <MessageSquare size={18} />
          Chat
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'ask' ? 'active' : ''}`}
          onClick={() => setMobileTab('ask')}
        >
          <Sparkles size={18} />
          Ask AI
        </button>
      </nav>

      {showAuthModal && (
        <AuthModal
          onClose={() => setShowAuthModal(false)}
          onSuccess={(token, user) => {
            saveAuth(token, user);
            setAuth({ token, user });
          }}
        />
      )}

      {showAskModal && (
        <AskMatchPanel matchId={selectedMatchId} isModal onClose={() => setShowAskModal(false)} />
      )}
    </div>
  );
}
